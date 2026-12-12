import { createHash, timingSafeEqual } from "node:crypto";
import { consumeLinkCode } from "@/lib/telegram-link";
import { createTelegram } from "@/server/notify/telegram";

export const dynamic = "force-dynamic";

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Webhook del bot (setWebhook con secret_token = TELEGRAM_WEBHOOK_SECRET).
 * Solo entiende "/start <código>" para vincular la cuenta; todo lo demás recibe una ayuda corta.
 */
export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || secret.length < 16 || !timingSafeEqual(digest(got), digest(secret)))
    return Response.json({ error: "unauthorized" }, { status: 401 });

  const update = (await req.json().catch(() => null)) as {
    message?: { chat?: { id?: number; type?: string }; text?: string };
  } | null;
  const chat = update?.message?.chat;
  const text = update?.message?.text?.trim() ?? "";
  if (!chat?.id || chat.type !== "private") return Response.json({ ok: true });

  const telegram = createTelegram();
  const m = /^\/start\s+(\S+)$/.exec(text);
  const linked = m ? await consumeLinkCode(m[1], String(chat.id)) : false;
  await telegram
    ?.send(
      String(chat.id),
      linked
        ? "Listo, vinculaste Telegram con Lokigi3. Te vamos a avisar acá de las reseñas nuevas con la respuesta sugerida."
        : "Para recibir avisos, entrá a tu panel de Lokigi3 → Avisos → Vincular Telegram.",
    )
    .catch(() => undefined);
  // Siempre 200: si no, Telegram reintenta el mismo update.
  return Response.json({ ok: true });
}
