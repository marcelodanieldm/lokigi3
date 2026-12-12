/** Vincular Telegram con un código de un solo uso. */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, schema, type Db } from "@/db";
import { consumeLinkCode, createLinkCode, unlinkTelegram } from "@/lib/telegram-link";

let db: Db;
const userId = `test-tg-${randomUUID().slice(0, 8)}`;
const getUser = async () => (await db.select().from(schema.user).where(eq(schema.user.id, userId)))[0];

beforeAll(async () => {
  db = createDb(process.env.DATABASE_URL);
  await db.insert(schema.user).values({ id: userId, name: "Tg", email: `${userId}@example.com` });
});
afterAll(async () => {
  await db.delete(schema.user).where(eq(schema.user.id, userId));
});

describe("vincular Telegram", () => {
  it("el código vincula el chat y pasa el canal a Telegram, una sola vez", async () => {
    const code = await createLinkCode(userId, db);
    expect(await consumeLinkCode(code, "4242", db)).toBe(true);
    expect(await getUser()).toMatchObject({ telegramChatId: "4242", preferredChannel: "telegram" });
    expect(await consumeLinkCode(code, "666", db)).toBe(false);
    expect((await getUser()).telegramChatId).toBe("4242");
  });

  it("un código nuevo invalida el anterior, y los vencidos o inventados no sirven", async () => {
    const old = await createLinkCode(userId, db);
    const fresh = await createLinkCode(userId, db);
    expect(await consumeLinkCode(old, "1", db)).toBe(false);
    expect(await consumeLinkCode("inventado123", "1", db)).toBe(false);
    expect(await consumeLinkCode("x'; drop table user;--", "1", db)).toBe(false);
    await db
      .update(schema.verification)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.verification.identifier, `telegram-link:${fresh}`));
    expect(await consumeLinkCode(fresh, "1", db)).toBe(false);
  });

  it("desvincular vuelve a email", async () => {
    await unlinkTelegram(userId, db);
    expect(await getUser()).toMatchObject({ telegramChatId: null, preferredChannel: "email" });
  });
});
