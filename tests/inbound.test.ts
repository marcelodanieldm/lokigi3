/** HU-04 (variante por email): reseñas que llegan reenviadas desde los avisos de Google. IA falsa, sin red. */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, forTenant, schema, type Db } from "@/db";
import type { Llm } from "@/server/ai/llm";
import { processInboundEmail, InboundEmail } from "@/server/reviews/inbound";
import { addLocation } from "@/lib/locations";
import { createTenant } from "@/lib/tenants";

let db: Db;
const run = randomUUID().slice(0, 8);
const userId = `test-in-${run}`;
const ownerEmail = `dueno-${run}@example.com`;
const sharedEmail = `cadena-${run}@example.com`;
let tenantId: string;
let locId: string;

const fakeLlm = (out: Partial<{ isNewReview: boolean; businessName: string | null; reviewerName: string | null; stars: number | null; text: string | null }>) => {
  const calls = { n: 0, prompts: [] as string[] };
  const llm: Llm = {
    json: async <T,>(prompt: string) => {
      calls.n++;
      calls.prompts.push(prompt);
      return { isNewReview: true, businessName: "Parrilla Don Tito", reviewerName: "Ana", stars: 2, text: "Tardaron mucho", ...out } as T;
    },
  };
  return { llm, calls };
};

const mail = (over: Partial<InboundEmail> = {}) =>
  InboundEmail.parse({
    messageId: `<${randomUUID()}@google.com>`,
    from: "Google Business Profile <businessprofile-noreply@google.com>",
    to: [`Dueño <${ownerEmail.toUpperCase()}>`],
    subject: "Ana dejó una reseña de Parrilla Don Tito",
    text: "Ana dejó una reseña de 2 estrellas: Tardaron mucho. Responder la reseña",
    ...over,
  });

beforeAll(async () => {
  db = createDb(process.env.DATABASE_URL);
  await db.insert(schema.user).values({ id: userId, name: "Tito", email: `${userId}@example.com` });
  tenantId = await createTenant({ userId, name: "Parrilla", country: "AR" }, db);
  locId = await forTenant(
    tenantId,
    async (tx) => {
      const [a] = await tx
        .insert(schema.locations)
        .values([
          { tenantId, name: "Parrilla Don Tito", notifyEmail: ownerEmail },
          { tenantId, name: "Sucursal Centro", notifyEmail: sharedEmail },
          { tenantId, name: "Sucursal Norte", notifyEmail: sharedEmail },
        ])
        .returning({ id: schema.locations.id });
      return a.id;
    },
    db,
  );
});

afterAll(async () => {
  if (tenantId) await forTenant(tenantId, (tx) => tx.delete(schema.tenants).where(eq(schema.tenants.id, tenantId)), db);
  await db.delete(schema.user).where(eq(schema.user.id, userId));
});

describe("reseñas por email", () => {
  it("crea la reseña en el local correcto y encola el borrador de respuesta", async () => {
    const { llm, calls } = fakeLlm({});
    const r = await processInboundEmail(mail(), { db, llm });
    expect(r.status).toBe("created");
    // A Gemini no le llegan ni el nombre de quien escribió ni el email del dueño.
    expect(calls.prompts[0]).not.toMatch(/Ana|@example\.com/i);
    if (r.status !== "created") return;
    const [rev] = await forTenant(tenantId, (tx) => tx.select().from(schema.reviews).where(eq(schema.reviews.id, r.reviewId)), db);
    expect(rev).toMatchObject({ locationId: locId, stars: 2, author: "Ana", body: "Tardaron mucho", source: "google_email" });
    const jobs = await forTenant(
      tenantId,
      (tx) => tx.select().from(schema.jobs).where(sql`${schema.jobs.payload}->>'reviewId' = ${r.reviewId}`),
      db,
    );
    expect(jobs.map((j) => j.type)).toEqual(["draft_reply"]);
  });

  it("el mismo email procesado dos veces no duplica la reseña", async () => {
    const m = mail();
    const { llm } = fakeLlm({});
    expect((await processInboundEmail(m, { db, llm })).status).toBe("created");
    expect((await processInboundEmail(m, { db, llm })).status).toBe("duplicate");
  });

  it("descarta lo que no es un aviso de Google sin gastar IA", async () => {
    const { llm, calls } = fakeLlm({});
    const r = await processInboundEmail(mail({ from: "promo@tienda.com", subject: "Ofertas", text: "50% off" }), { db, llm });
    expect(r).toEqual({ status: "ignored", reason: "not_review" });
    expect(calls.n).toBe(0);
  });

  it("ignora avisos para emails que no son de ningún local, sin gastar IA", async () => {
    const { llm, calls } = fakeLlm({});
    const r = await processInboundEmail(mail({ to: [`otro-${run}@example.com`] }), { db, llm });
    expect(r).toEqual({ status: "ignored", reason: "no_location" });
    expect(calls.n).toBe(0);
  });

  it("ignora resúmenes y avisos que no son reseñas nuevas", async () => {
    const { llm } = fakeLlm({ isNewReview: false, stars: null });
    expect(await processInboundEmail(mail(), { db, llm })).toEqual({ status: "ignored", reason: "not_review" });
  });

  it("si un email recibe avisos de varios locales, elige por el nombre del negocio", async () => {
    const { llm } = fakeLlm({ businessName: "Sucursal Norte" });
    const r = await processInboundEmail(mail({ to: [sharedEmail] }), { db, llm });
    expect(r.status).toBe("created");
    const { llm: llm2 } = fakeLlm({ businessName: "Otra cosa" });
    expect(await processInboundEmail(mail({ to: [sharedEmail] }), { db, llm: llm2 })).toEqual({
      status: "ignored",
      reason: "ambiguous_location",
    });
  });

  it("sin clave de IA avisa para reintentar más tarde", async () => {
    expect(await processInboundEmail(mail(), { db, llm: null })).toEqual({ status: "ai_unavailable" });
  });
});

describe("alta de locales", () => {
  it("respeta el máximo de locales del plan", async () => {
    // El tenant de prueba ya tiene 3 locales y Esencial permite 1.
    const r = await addLocation({ tenantId, userId, name: "Otro", notifyEmail: "x@example.com" }, db);
    expect(r).toEqual({ ok: false, reason: "plan_limit" });
  });

  it("un tenant nuevo agrega su primer local con el email normalizado", async () => {
    const t2 = await createTenant({ userId, name: "Café", country: "AR" }, db);
    try {
      const r = await addLocation({ tenantId: t2, userId, name: "Café Uno", notifyEmail: " Cafe@Example.COM " }, db);
      expect(r.ok).toBe(true);
      const rows = await forTenant(t2, (tx) => tx.select().from(schema.locations), db);
      expect(rows.map((l) => l.notifyEmail)).toEqual(["cafe@example.com"]);
    } finally {
      await forTenant(t2, (tx) => tx.delete(schema.tenants).where(eq(schema.tenants.id, t2)), db);
    }
  });
});

describe("confirmación del reenvío de Gmail", () => {
  const confirm = (requester: string) =>
    InboundEmail.parse({
      messageId: `<${randomUUID()}@google.com>`,
      from: "Equipo de Gmail <forwarding-noreply@google.com>",
      to: ["resenas@dmglobal.tech"],
      subject: `(#987654321) Confirmación de reenvío de Gmail: recibir correo de ${requester}`,
      text: `${requester} solicitó reenviar automáticamente su correo a resenas@dmglobal.tech.
Código de confirmación: 987654321
Para permitirlo, hacé clic en este enlace: https://mail-settings.google.com/mail/vf-abc123-XYZ
https://evil.example.com/mail/phish`,
    });

  it("le reenvía el código y el enlace de Google al dueño del local, sin IA", async () => {
    const sent: { to: string; text: string }[] = [];
    const email = async (to: string, _s: string, _h: string, text: string) => void sent.push({ to, text });
    const { llm, calls } = fakeLlm({});
    expect(await processInboundEmail(confirm(ownerEmail), { db, llm, email })).toEqual({ status: "forwarding_code_sent" });
    expect(calls.n).toBe(0);
    expect(sent[0].to).toBe(ownerEmail);
    expect(sent[0].text).toContain("987654321");
    expect(sent[0].text).toContain("https://mail-settings.google.com/mail/vf-abc123-XYZ");
    expect(sent[0].text).not.toContain("evil.example.com");
  });

  it("si quien pide el reenvío no es el email de ningún local, no manda nada", async () => {
    const sent: string[] = [];
    const email = async (to: string) => void sent.push(to);
    expect(await processInboundEmail(confirm(`extrano-${run}@example.com`), { db, llm: null, email })).toEqual({
      status: "ignored",
      reason: "unknown_requester",
    });
    expect(sent).toHaveLength(0);
  });
});
