/** Bot de Telegram (gratis). Sin TELEGRAM_BOT_TOKEN devuelve null y los avisos van por email. */
export type TelegramButton = { text: string; url: string } | { text: string; copyText: string };

export interface Telegram {
  send(chatId: string, text: string, buttons?: TelegramButton[]): Promise<void>;
}

export function createTelegram(token = process.env.TELEGRAM_BOT_TOKEN): Telegram | null {
  if (!token) return null;
  return {
    async send(chatId, text, buttons = []) {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          link_preview_options: { is_disabled: true },
          reply_markup: buttons.length
            ? {
                inline_keyboard: buttons.map((b) => [
                  "url" in b ? { text: b.text, url: b.url } : { text: b.text, copy_text: { text: b.copyText.slice(0, 256) } },
                ]),
              }
            : undefined,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`Telegram ${res.status}`);
    },
  };
}
