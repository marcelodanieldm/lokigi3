"use server";
import { redirect } from "next/navigation";
import { NotificationSettings, saveNotificationPrefs } from "@/lib/notifications";
import { requireTenant } from "@/lib/session";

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
