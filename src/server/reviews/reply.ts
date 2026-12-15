import { and, eq } from "drizzle-orm";
import { forTenant, getDb, schema, type Db } from "@/db";
import { sendEmail } from "@/lib/email";
import type { Llm } from "@/server/ai/llm";
import { maskBusinessData, redactPII } from "@/server/ai/redact";
import { enqueueJob } from "@/server/jobs";
import type { Telegram } from "@/server/notify/telegram";

const REPLY_SCHEMA = {
  type: "OBJECT",
  properties: { reply: { type: "STRING" } },
  required: ["reply"],
};

/**
 * draft_reply: escribe la respuesta sugerida con el tono que eligió el cliente para ese local,
 * la deja en estado "sugerida" y encola el aviso. A la IA solo va texto público de la reseña.
 */
export async function draftReply(tenantId: string, reviewId: string, deps: { db?: Db; llm: Llm }) {
  const db = deps.db ?? getDb();
  const data = await forTenant(
    tenantId,
    async (tx) => {
      const [r] = await tx
        .select({ review: schema.reviews, loc: schema.locations })
        .from(schema.reviews)
        .innerJoin(schema.locations, eq(schema.locations.id, schema.reviews.locationId))
        .where(eq(schema.reviews.id, reviewId));
      return r;
    },
    db,
  );
  if (!data || data.review.status !== "nueva") return "skipped" as const;

  const { review, loc } = data;
  // Sin datos personales para la IA: ni el nombre del autor ni emails o teléfonos de la reseña.
  // Los datos de contacto del propio negocio (en sus indicaciones) viajan como [DATO1] y se restauran.
  const tone = maskBusinessData(loc.brandTone?.trim() || "Cercano y cálido, sin exagerar.");
  const out = await deps.llm.json<{ reply: string }>(
    [
      `Sos quien responde las reseñas de Google de "${loc.name}". Escribí la respuesta pública del negocio.`,
      "Reglas: en el idioma de la reseña; sin inventar datos (horarios, promociones, nombres de empleados);",
      "si es negativa, reconocé el problema sin discutir e invitá a seguir la conversación en privado;",
      "si es positiva, agradecé mencionando algo concreto de la reseña; máximo 4 oraciones; sin hashtags ni emojis.",
      "No uses el nombre de quien escribió la reseña. Si las indicaciones traen marcas como [DATO1], copialas tal cual.",
      `Indicaciones del negocio: ${tone.masked}`,
      "",
      `Reseña de un cliente (${review.stars} de 5 estrellas):`,
      redactPII(review.body?.trim() || "(sin texto, solo estrellas)", [review.author]),
    ].join("\n"),
    REPLY_SCHEMA,
  );
  const reply = tone.restore(out.reply?.trim() ?? "").slice(0, 4000);
  if (!reply) throw new Error("respuesta vacía");

  await forTenant(
    tenantId,
    async (tx) => {
      await tx
        .update(schema.reviews)
        .set({ replyText: reply, status: "sugerida", updatedAt: new Date() })
        .where(and(eq(schema.reviews.id, reviewId), eq(schema.reviews.status, "nueva")));
      await enqueueJob(tx, { tenantId, type: "notify_review", payload: { reviewId } });
    },
    db,
  );
  return "drafted" as const;
}

const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

export function googleReviewsUrl(placeId: string | null) {
  return placeId
    ? `https://search.google.com/local/reviews?placeid=${encodeURIComponent(placeId)}`
    : "https://business.google.com/reviews";
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * notify_review: avisa a cada persona del negocio según lo que eligió en /app/ajustes.
 * Telegram si lo vinculó y el bot está configurado; si no (o WhatsApp todavía sin activar), email.
 */
export async function notifyReview(
  tenantId: string,
  reviewId: string,
  deps: { db?: Db; telegram: Telegram | null; email?: typeof sendEmail },
) {
  const db = deps.db ?? getDb();
  const email = deps.email ?? sendEmail;
  const data = await forTenant(
    tenantId,
    async (tx) => {
      const [r] = await tx
        .select({ review: schema.reviews, loc: schema.locations })
        .from(schema.reviews)
        .innerJoin(schema.locations, eq(schema.locations.id, schema.reviews.locationId))
        .where(eq(schema.reviews.id, reviewId));
      const people = await tx
        .select({
          notifyReviews: schema.memberships.notifyReviews,
          email: schema.user.email,
          channel: schema.user.preferredChannel,
          telegramChatId: schema.user.telegramChatId,
        })
        .from(schema.memberships)
        .innerJoin(schema.user, eq(schema.user.id, schema.memberships.userId))
        .where(eq(schema.memberships.tenantId, tenantId));
      return r ? { ...r, people } : null;
    },
    db,
  );
  if (!data) return { sent: 0 };
  const { review, loc, people } = data;
  const url = googleReviewsUrl(loc.placeId);
  const reply = review.replyText ?? "";
  const head = `${loc.name}: nueva reseña ${stars(review.stars)} de ${review.author ?? "un cliente"}`;
  const body = review.body?.trim() || "(sin texto)";

  let sent = 0;
  for (const p of people) {
    if (p.notifyReviews === "ninguna") continue;
    if (p.notifyReviews === "negativas" && review.stars > 3) continue;
    if (p.channel === "telegram" && p.telegramChatId && deps.telegram) {
      await deps.telegram.send(
        p.telegramChatId,
        `${head}\n\n"${body}"\n\nRespuesta sugerida:\n${reply}`,
        [
          { text: "Copiar respuesta", copyText: reply },
          { text: "Responder en Google", url },
        ],
      );
    } else {
      await email(
        p.email,
        head,
        `<p><strong>${esc(head)}</strong></p><blockquote>${esc(body)}</blockquote>
<p>Respuesta sugerida (copiala y pegala en Google):</p><blockquote>${esc(reply)}</blockquote>
<p><a href="${esc(url)}">Responder en Google</a></p>`,
        `${head}\n\n"${body}"\n\nRespuesta sugerida (copiala y pegala en Google):\n${reply}\n\nResponder en Google: ${url}`,
      );
    }
    sent++;
  }
  return { sent };
}
