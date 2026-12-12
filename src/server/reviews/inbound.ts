import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { forTenant, getDb, schema, type Db } from "@/db";
import { createGemini, type Llm } from "@/server/ai/llm";
import { enqueueJob } from "@/server/jobs";

/**
 * Reseñas que llegan por email: Google le avisa al dueño de cada reseña nueva
 * y el dueño reenvía esos avisos a la casilla de Lokigi3. n8n lee la casilla y
 * llama a /api/internal/inbound-email con cada mensaje.
 */
export const InboundEmail = z.object({
  messageId: z.string().min(1).max(500),
  from: z.string().max(500).default(""),
  /** Destinatarios originales (el email del dueño que recibe los avisos de Google). */
  to: z.array(z.string().max(500)).max(20).default([]),
  subject: z.string().max(1000).default(""),
  date: z.string().max(100).optional(),
  text: z.string().max(50_000).default(""),
});
export type InboundEmail = z.infer<typeof InboundEmail>;

export type InboundOutcome =
  | { status: "created"; reviewId: string; tenantId: string }
  | { status: "duplicate" }
  | { status: "ignored"; reason: "not_review" | "no_location" | "ambiguous_location" }
  | { status: "ai_unavailable" };

type Extracted = {
  isNewReview: boolean;
  businessName: string | null;
  reviewerName: string | null;
  stars: number | null;
  text: string | null;
};

const EXTRACT_SCHEMA = {
  type: "OBJECT",
  properties: {
    isNewReview: { type: "BOOLEAN" },
    businessName: { type: "STRING", nullable: true },
    reviewerName: { type: "STRING", nullable: true },
    stars: { type: "INTEGER", nullable: true },
    text: { type: "STRING", nullable: true },
  },
  required: ["isNewReview", "businessName", "reviewerName", "stars", "text"],
};

/** Filtro barato antes de gastar IA: tiene que parecer un aviso de Google. */
export function looksLikeGoogleReview(e: InboundEmail) {
  const hay = `${e.from} ${e.subject} ${e.text.slice(0, 3000)}`.toLowerCase();
  return hay.includes("google") && /(rese[ñn]a|review|opini[oó]n|avalia[cç][aã]o|estrellas|stars)/.test(hay);
}

function emailsIn(list: string[]) {
  const out = new Set<string>();
  for (const s of list) for (const m of s.toLowerCase().matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g)) out.add(m[0]);
  return [...out];
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export async function processInboundEmail(
  email: InboundEmail,
  deps: { db?: Db; llm?: Llm | null } = {},
): Promise<InboundOutcome> {
  const db = deps.db ?? getDb();
  if (!looksLikeGoogleReview(email)) return { status: "ignored", reason: "not_review" };

  // 1. ¿De qué local es? Por el email que recibió el aviso de Google.
  const candidates: { tenant_id: string; location_id: string; name: string }[] = [];
  for (const addr of emailsIn(email.to)) {
    const rows = await db.execute<{ tenant_id: string; location_id: string; name: string }>(
      sql`select * from find_locations_by_notify_email(${addr})`,
    );
    candidates.push(...rows);
  }
  if (candidates.length === 0) return { status: "ignored", reason: "no_location" };

  // 2. Extraer la reseña con IA (los formatos de Google cambian; las reglas se rompen).
  const llm = deps.llm === undefined ? createGemini() : deps.llm;
  if (!llm) return { status: "ai_unavailable" };
  const ex = await llm.json<Extracted>(
    [
      "Este es un email de Google que avisa sobre actividad en un Perfil de Negocio.",
      "Si avisa de una reseña nueva, extraé: nombre del negocio, nombre de quien escribió la reseña,",
      "estrellas (1 a 5) y el texto completo de la reseña tal cual (null si no tiene texto).",
      "Si no es un aviso de reseña nueva (por ejemplo, un resumen mensual o una pregunta), isNewReview = false.",
      "",
      `Asunto: ${email.subject}`,
      "Cuerpo:",
      email.text.slice(0, 8000),
    ].join("\n"),
    EXTRACT_SCHEMA,
  );
  if (!ex.isNewReview || !ex.stars || ex.stars < 1 || ex.stars > 5) return { status: "ignored", reason: "not_review" };

  // 3. Si el mismo email recibe avisos de varios locales, elegir por nombre.
  let target = candidates.length === 1 ? candidates[0] : undefined;
  if (!target && ex.businessName) {
    const b = norm(ex.businessName);
    const hits = candidates.filter((c) => b.includes(norm(c.name)) || norm(c.name).includes(b));
    if (hits.length === 1) target = hits[0];
  }
  if (!target) return { status: "ignored", reason: "ambiguous_location" };

  const externalId = createHash("sha256").update(email.messageId).digest("hex").slice(0, 40);
  const reviewedAt = email.date && !Number.isNaN(Date.parse(email.date)) ? new Date(email.date) : new Date();
  const t = target;

  return forTenant(t.tenant_id, async (tx) => {
    const [row] = await tx
      .insert(schema.reviews)
      .values({
        tenantId: t.tenant_id,
        locationId: t.location_id,
        source: "google_email",
        externalId,
        author: ex.reviewerName?.slice(0, 200) ?? null,
        stars: ex.stars!,
        body: ex.text?.slice(0, 10_000) ?? null,
        reviewedAt,
      })
      .onConflictDoNothing()
      .returning({ id: schema.reviews.id });
    if (!row) return { status: "duplicate" } as const;
    await enqueueJob(tx, { tenantId: t.tenant_id, type: "draft_reply", payload: { reviewId: row.id } });
    return { status: "created", reviewId: row.id, tenantId: t.tenant_id } as const;
  });
}
