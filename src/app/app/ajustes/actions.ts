"use server";
import { redirect } from "next/navigation";
import { NotificationSettings, saveNotificationPrefs } from "@/lib/notifications";
import { requireTenant, requireUser } from "@/lib/session";
import { createLinkCode, unlinkTelegram } from "@/lib/telegram-link";

export async function saveNotifications(formData: FormData) {
  const { user, tenant } = await requireTenant();
  const parsed = NotificationSettings.safeParse({
    channel: formData.get("channel"),
    notifyReviews: formData.get("notifyReviews"),
  });
  if (!parsed.success) redirect("/app/ajustes?error=datos");
  const r = await saveNotificationPrefs({ tenantId: tenant.id, userId: user.id, settings: parsed.data });
  redirect(r.ok ? "/app/ajustes?ok=1" : `/app/ajustes?error=${r.reason}`);
}

export async function startTelegramLink() {
  const user = await requireUser();
  const bot = process.env.TELEGRAM_BOT_USERNAME;
  if (!bot) redirect("/app/ajustes?error=telegram_off");
  const code = await createLinkCode(user.id);
  redirect(`https://t.me/${bot}?start=${code}`);
}

export async function disconnectTelegram() {
  const user = await requireUser();
  await unlinkTelegram(user.id);
  redirect("/app/ajustes?ok=1");
}
