/** Respuesta sugerida y avisos según la configuración del cliente. IA, Telegram y email falsos. */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, forTenant, schema, type Db } from "@/db";
import { addLocation, updateLocation } from "@/lib/locations";
import { saveNotificationPrefs } from "@/lib/notifications";
import { createTenant } from "@/lib/tenants";
import { LlmError, type Llm } from "@/server/ai/llm";
import { enqueueJob } from "@/server/jobs";
import type { Telegram } from "@/server/notify/telegram";
import { draftReply, notifyReview } from "@/server/reviews/reply";
import { runJobs } from "@/server/worker";

let db: Db;
const run = randomUUID().slice(0, 8);
const owner = `test-rep-a-${run}`;
const admin = `test-rep-b-${run}`;
let tenantId: string;
let locId: string;

function fakeLlm(reply = "¡Gracias, Ana!") {
  const prompts: string[] = [];
  const llm: Llm = { json: async <T,>(p: string) => (prompts.push(p), { reply }) as T };
  return { llm, prompts };
}
function fakeTelegram() {
  const sent: { chatId: string; text: string; buttons: unknown }[] = [];
  const telegram: Telegram = { send: async (chatId, text, buttons) => void sent.push({ chatId, text, buttons }) };
  return { telegram, sent };
}
function fakeEmail() {
  const sent: { to: string; subject: string; text: string }[] = [];
  const email = async (to: string, subject: string, _html: string, text: string) => void sent.push({ to, subject, text });
  return { email, sent };
}

async function newReview(stars: number) {
  return forTenant(
    tenantId,
    async (tx) => {
      const [r] = await tx
        .insert(schema.reviews)
        .values({ tenantId, locationId: locId, externalId: randomUUID(), stars, author: "Ana", body: "Rico todo", reviewedAt: new Date() })
        .returning({ id: schema.reviews.id });
      return r.id;
    },
    db,
  );
}
const getReview = (id: string) =>
  forTenant(tenantId, async (tx) => (await tx.select().from(schema.reviews).where(eq(schema.reviews.id, id)))[0], db);

beforeAll(async () => {
  db = createDb(process.env.DATABASE_URL);
  await db.insert(schema.user).values([
    { id: owner, name: "Dueña", email: `${owner}@example.com` },
    { id: admin, name: "Encargado", email: `${admin}@example.com`, telegramChatId: "999" },
  ]);
  tenantId = await createTenant({ userId: owner, name: "Resto", country: "AR" }, db);
  await forTenant(tenantId, (tx) => tx.insert(schema.memberships).values({ tenantId, userId: admin, role: "admin" }), db);
  const r = await addLocation({ tenantId, userId: owner, name: "Resto Centro", notifyEmail: `${owner}@example.com` }, db);
  if (!r.ok) throw new Error("setup");
  locId = r.id;
  await updateLocation(
    { tenantId, userId: owner, id: locId, settings: { name: "Resto Centro", notifyEmail: `${owner}@example.com`, inboundEnabled: true, brandTone: "Firmá como Lucía" } },
    db,
  );
  await saveNotificationPrefs({ tenantId, userId: admin, settings: { channel: "telegram", notifyReviews: "negativas" } }, db);
});

afterAll(async () => {
  if (tenantId) await forTenant(tenantId, (tx) => tx.delete(schema.tenants).where(eq(schema.tenants.id, tenantId)), db);
  await db.delete(schema.user).where(eq(schema.user.id, owner));
  await db.delete(schema.user).where(eq(schema.user.id, admin));
});

describe("respuesta sugerida", () => {
  it("usa el tono del local, deja la reseña sugerida y encola el aviso", async () => {
    const id = await newReview(5);
    const { llm, prompts } = fakeLlm();
    expect(await draftReply(tenantId, id, { db, llm })).toBe("drafted");
    expect(prompts[0]).toContain("Firmá como Lucía");
    expect(prompts[0]).not.toContain("@example.com");
    expect(prompts[0]).not.toContain("Ana");
    expect(await getReview(id)).toMatchObject({ status: "sugerida", replyText: "¡Gracias, Ana!" });
    const jobs = await forTenant(tenantId, (tx) => tx.select().from(schema.jobs).where(eq(schema.jobs.type, "notify_review")), db);
    expect(jobs.some((j) => j.payload && (j.payload as { reviewId?: string }).reviewId === id)).toBe(true);
    // Una segunda vez no la vuelve a escribir.
    expect(await draftReply(tenantId, id, { db, llm })).toBe("skipped");
  });
});

describe("avisos según lo que eligió cada persona", () => {
  it("reseña positiva: solo a quien pidió todas, por su canal (email)", async () => {
    const id = await newReview(5);
    await draftReply(tenantId, id, { db, llm: fakeLlm().llm });
    const tg = fakeTelegram();
    const em = fakeEmail();
    expect(await notifyReview(tenantId, id, { db, telegram: tg.telegram, email: em.email })).toEqual({ sent: 1 });
    expect(tg.sent).toHaveLength(0);
    expect(em.sent[0].to).toBe(`${owner}@example.com`);
    expect(em.sent[0].text).toContain("¡Gracias, Ana!");
  });

  it("reseña negativa: también al encargado por Telegram, con botones de copiar y responder", async () => {
    const id = await newReview(2);
    await draftReply(tenantId, id, { db, llm: fakeLlm("Lamentamos lo ocurrido").llm });
    const tg = fakeTelegram();
    const em = fakeEmail();
    expect(await notifyReview(tenantId, id, { db, telegram: tg.telegram, email: em.email })).toEqual({ sent: 2 });
    expect(tg.sent[0]).toMatchObject({ chatId: "999" });
    expect(tg.sent[0].buttons).toEqual([
      { text: "Copiar respuesta", copyText: "Lamentamos lo ocurrido" },
      { text: "Responder en Google", url: "https://business.google.com/reviews" },
    ]);
  });

  it("sin bot de Telegram configurado, el aviso cae a email", async () => {
    const id = await newReview(1);
    const em = fakeEmail();
    await notifyReview(tenantId, id, { db, telegram: null, email: em.email });
    expect(em.sent.map((s) => s.to).sort()).toEqual([`${admin}@example.com`, `${owner}@example.com`].sort());
  });
});

describe("worker", () => {
  it("procesa draft_reply y notify_review de punta a punta", async () => {
    const id = await newReview(4);
    await forTenant(tenantId, (tx) => enqueueJob(tx, { tenantId, type: "draft_reply", payload: { reviewId: id } }), db);
    const tg = fakeTelegram();
    // Limpia lo que dejaron los tests anteriores en la cola.
    await runJobs(50, { db, llm: fakeLlm().llm, telegram: tg.telegram });
    await runJobs(50, { db, llm: fakeLlm().llm, telegram: tg.telegram });
    expect((await getReview(id)).status).toBe("sugerida");
  });

  it("si la IA está sin cupo, el trabajo queda para después sin contar como error", async () => {
    const id = await newReview(3);
    const jobId = await forTenant(tenantId, (tx) => enqueueJob(tx, { tenantId, type: "draft_reply", payload: { reviewId: id } }), db);
    const llm: Llm = { json: async () => { throw new LlmError("Gemini 429", 429); } };
    const r = await runJobs(50, { db, llm, telegram: null });
    expect(r.rate_limited).toBeGreaterThanOrEqual(1);
    const job = await forTenant(tenantId, async (tx) => (await tx.select().from(schema.jobs).where(eq(schema.jobs.id, jobId)))[0], db);
    expect(job).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("sin clave de IA no toma los draft_reply", async () => {
    const id = await newReview(3);
    const jobId = await forTenant(tenantId, (tx) => enqueueJob(tx, { tenantId, type: "draft_reply", payload: { reviewId: id } }), db);
    await runJobs(50, { db, llm: null, telegram: null });
    const job = await forTenant(tenantId, async (tx) => (await tx.select().from(schema.jobs).where(eq(schema.jobs.id, jobId)))[0], db);
    expect(job.status).toBe("pending");
  });
});
