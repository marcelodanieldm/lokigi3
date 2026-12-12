/** Configuración por cliente: locales (email, pausa, tono) y avisos por persona. */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, forTenant, schema, type Db } from "@/db";
import type { Llm } from "@/server/ai/llm";
import { addLocation, getLocation, updateLocation } from "@/lib/locations";
import { getNotificationPrefs, saveNotificationPrefs } from "@/lib/notifications";
import { createTenant } from "@/lib/tenants";
import { InboundEmail, processInboundEmail } from "@/server/reviews/inbound";

let db: Db;
const run = randomUUID().slice(0, 8);
const userId = `test-cfg-${run}`;
const email = `cfg-${run}@example.com`;
let tenantA: string;
let tenantB: string;
let locA: string;

const llm: Llm = {
  json: async <T,>() => ({ isNewReview: true, businessName: "Local A", reviewerName: "Ana", stars: 5, text: "Genial" }) as T,
};
const mail = () =>
  InboundEmail.parse({
    messageId: `<${randomUUID()}@google.com>`,
    from: "Google <businessprofile-noreply@google.com>",
    to: [email],
    subject: "Nueva reseña de Local A",
    text: "Ana dejó una reseña de 5 estrellas",
  });

beforeAll(async () => {
  db = createDb(process.env.DATABASE_URL);
  await db.insert(schema.user).values({ id: userId, name: "Cfg", email: `${userId}@example.com` });
  tenantA = await createTenant({ userId, name: "A", country: "AR" }, db);
  tenantB = await createTenant({ userId, name: "B", country: "AR" }, db);
  const r = await addLocation({ tenantId: tenantA, userId, name: "Local A", notifyEmail: email }, db);
  if (!r.ok) throw new Error("setup");
  locA = r.id;
});

afterAll(async () => {
  for (const t of [tenantA, tenantB])
    if (t) await forTenant(t, (tx) => tx.delete(schema.tenants).where(eq(schema.tenants.id, t)), db);
  await db.delete(schema.user).where(eq(schema.user.id, userId));
});

describe("configuración del local", () => {
  it("guarda email normalizado y tono", async () => {
    const ok = await updateLocation(
      { tenantId: tenantA, userId, id: locA, settings: { name: "Local A", notifyEmail: ` ${email.toUpperCase()} `, inboundEnabled: true, brandTone: "Firmá como Tito" } },
      db,
    );
    expect(ok).toBe(true);
    expect(await getLocation(tenantA, locA, db)).toMatchObject({ notifyEmail: email, brandTone: "Firmá como Tito" });
  });

  it("otro negocio no puede ver ni cambiar el local", async () => {
    expect(await getLocation(tenantB, locA, db)).toBeNull();
    const ok = await updateLocation(
      { tenantId: tenantB, userId, id: locA, settings: { name: "Hackeado", notifyEmail: "x@example.com", inboundEnabled: false, brandTone: "" } },
      db,
    );
    expect(ok).toBe(false);
    expect((await getLocation(tenantA, locA, db))?.name).toBe("Local A");
  });

  it("con la lectura pausada, los avisos de ese local se ignoran", async () => {
    const base = { name: "Local A", notifyEmail: email, brandTone: "" };
    await updateLocation({ tenantId: tenantA, userId, id: locA, settings: { ...base, inboundEnabled: false } }, db);
    expect(await processInboundEmail(mail(), { db, llm })).toEqual({ status: "ignored", reason: "no_location" });
    await updateLocation({ tenantId: tenantA, userId, id: locA, settings: { ...base, inboundEnabled: true } }, db);
    expect((await processInboundEmail(mail(), { db, llm })).status).toBe("created");
  });
});

describe("avisos por persona", () => {
  it("por defecto: email y todas las reseñas", async () => {
    expect(await getNotificationPrefs(tenantA, userId, db)).toEqual({
      channel: "email",
      notifyReviews: "todas",
      telegramLinked: false,
      whatsappAllowed: false,
    });
  });

  it("qué reseñas avisar es por negocio", async () => {
    expect(await saveNotificationPrefs({ tenantId: tenantA, userId, settings: { channel: "email", notifyReviews: "negativas" } }, db)).toEqual({ ok: true });
    expect((await getNotificationPrefs(tenantA, userId, db)).notifyReviews).toBe("negativas");
    expect((await getNotificationPrefs(tenantB, userId, db)).notifyReviews).toBe("todas");
  });

  it("Telegram pide la cuenta vinculada y WhatsApp un plan que lo incluya", async () => {
    const s = (channel: "telegram" | "whatsapp") => saveNotificationPrefs({ tenantId: tenantA, userId, settings: { channel, notifyReviews: "todas" } }, db);
    expect(await s("telegram")).toEqual({ ok: false, reason: "telegram_not_linked" });
    expect(await s("whatsapp")).toEqual({ ok: false, reason: "whatsapp_not_in_plan" });
    await db.update(schema.user).set({ telegramChatId: "123" }).where(eq(schema.user.id, userId));
    expect(await s("telegram")).toEqual({ ok: true });
    expect((await getNotificationPrefs(tenantB, userId, db)).channel).toBe("telegram");
  });
});
