import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, like } from "drizzle-orm";
import { getDb, schema, type Db } from "@/db";

const PREFIX = "telegram-link:";
const TTL_MS = 15 * 60_000;

/** Código de un solo uso para vincular Telegram: el usuario abre t.me/<bot>?start=<código>. */
export async function createLinkCode(userId: string, db: Db = getDb()) {
  const code = randomBytes(12).toString("base64url"); // 16 caracteres, válidos para /start
  await db.delete(schema.verification).where(and(eq(schema.verification.value, userId), like(schema.verification.identifier, `${PREFIX}%`)));
  await db.insert(schema.verification).values({
    id: randomUUID(),
    identifier: PREFIX + code,
    value: userId,
    expiresAt: new Date(Date.now() + TTL_MS),
  });
  return code;
}

/** Consume el código (una sola vez) y guarda el chat. Devuelve false si no existe o venció. */
export async function consumeLinkCode(code: string, chatId: string, db: Db = getDb()) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(code)) return false;
  const [row] = await db
    .delete(schema.verification)
    .where(and(eq(schema.verification.identifier, PREFIX + code), gt(schema.verification.expiresAt, new Date())))
    .returning({ userId: schema.verification.value });
  if (!row) return false;
  await db
    .update(schema.user)
    .set({ telegramChatId: chatId, preferredChannel: "telegram", updatedAt: new Date() })
    .where(eq(schema.user.id, row.userId));
  return true;
}

export async function unlinkTelegram(userId: string, db: Db = getDb()) {
  await db
    .update(schema.user)
    .set({ telegramChatId: null, preferredChannel: "email", updatedAt: new Date() })
    .where(eq(schema.user.id, userId));
}
