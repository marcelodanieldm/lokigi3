import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { forTenant, getDb, schema, type Db } from "@/db";

export const CHANNELS = ["email", "telegram", "whatsapp"] as const;
export const NOTIFY_REVIEWS = ["todas", "negativas", "ninguna"] as const;

export const NotificationSettings = z.object({
  channel: z.enum(CHANNELS),
  notifyReviews: z.enum(NOTIFY_REVIEWS),
});
export type NotificationSettings = z.infer<typeof NotificationSettings>;

export type NotificationPrefs = NotificationSettings & {
  telegramLinked: boolean;
  whatsappAllowed: boolean;
};

export async function getNotificationPrefs(tenantId: string, userId: string, db?: Db): Promise<NotificationPrefs> {
  const d = db ?? getDb();
  const [u] = await d
    .select({ channel: schema.user.preferredChannel, telegramChatId: schema.user.telegramChatId })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  const row = await forTenant(
    tenantId,
    async (tx) => {
      const [r] = await tx
        .select({ notifyReviews: schema.memberships.notifyReviews, whatsapp: schema.plans.includesWhatsapp })
        .from(schema.memberships)
        .innerJoin(schema.tenants, eq(schema.tenants.id, schema.memberships.tenantId))
        .innerJoin(schema.plans, eq(schema.plans.id, schema.tenants.planId))
        .where(and(eq(schema.memberships.tenantId, tenantId), eq(schema.memberships.userId, userId)));
      return r;
    },
    d,
  );
  return {
    channel: (u?.channel ?? "email") as NotificationSettings["channel"],
    notifyReviews: (row?.notifyReviews ?? "todas") as NotificationSettings["notifyReviews"],
    telegramLinked: Boolean(u?.telegramChatId),
    whatsappAllowed: Boolean(row?.whatsapp),
  };
}

export type SaveResult = { ok: true } | { ok: false; reason: "telegram_not_linked" | "whatsapp_not_in_plan" };

/**
 * El canal es de la persona (vale para todos sus negocios); qué reseñas avisar es por negocio.
 * WhatsApp solo en planes que lo incluyen; Telegram solo con la cuenta vinculada.
 */
export async function saveNotificationPrefs(
  input: { tenantId: string; userId: string; settings: NotificationSettings },
  db?: Db,
): Promise<SaveResult> {
  const d = db ?? getDb();
  const current = await getNotificationPrefs(input.tenantId, input.userId, d);
  const { channel, notifyReviews } = input.settings;
  if (channel === "telegram" && !current.telegramLinked) return { ok: false, reason: "telegram_not_linked" };
  if (channel === "whatsapp" && !current.whatsappAllowed) return { ok: false, reason: "whatsapp_not_in_plan" };
  await d.update(schema.user).set({ preferredChannel: channel, updatedAt: new Date() }).where(eq(schema.user.id, input.userId));
  await forTenant(
    input.tenantId,
    (tx) =>
      tx
        .update(schema.memberships)
        .set({ notifyReviews })
        .where(and(eq(schema.memberships.tenantId, input.tenantId), eq(schema.memberships.userId, input.userId))),
    d,
  );
  return { ok: true };
}
