import { count, eq } from "drizzle-orm";
import { z } from "zod";
import { forTenant, schema, type Db } from "@/db";

export type AddLocationResult = { ok: true; id: string } | { ok: false; reason: "plan_limit" };

export function listLocations(tenantId: string, db?: Db) {
  return forTenant(
    tenantId,
    (tx) =>
      tx
        .select({
          id: schema.locations.id,
          name: schema.locations.name,
          notifyEmail: schema.locations.notifyEmail,
          inboundEnabled: schema.locations.inboundEnabled,
        })
        .from(schema.locations)
        .orderBy(schema.locations.createdAt),
    db,
  );
}

/** Alta de un local, respetando el máximo de locales del plan. El email se guarda normalizado. */
export function addLocation(
  input: { tenantId: string; userId: string; name: string; notifyEmail: string },
  db?: Db,
): Promise<AddLocationResult> {
  const { tenantId } = input;
  return forTenant(
    tenantId,
    async (tx) => {
      const [t] = await tx
        .select({ max: schema.plans.maxLocations })
        .from(schema.tenants)
        .innerJoin(schema.plans, eq(schema.plans.id, schema.tenants.planId))
        .where(eq(schema.tenants.id, tenantId))
        .for("update", { of: schema.tenants });
      const [{ n }] = await tx.select({ n: count() }).from(schema.locations);
      if (!t || n >= t.max) return { ok: false, reason: "plan_limit" } as const;
      const [loc] = await tx
        .insert(schema.locations)
        .values({ tenantId, name: input.name, notifyEmail: input.notifyEmail.trim().toLowerCase() })
        .returning({ id: schema.locations.id });
      await tx.insert(schema.auditLog).values({
        tenantId,
        userId: input.userId,
        action: "location.created",
        detail: { locationId: loc.id, name: input.name },
      });
      return { ok: true, id: loc.id } as const;
    },
    db,
  );
}

export const TONE_PRESETS = {
  cercano: "Cercano y cálido, tuteando, sin exagerar.",
  formal: "Formal y respetuoso, de usted.",
  breve: "Breve y directo, dos o tres oraciones.",
} as const;

export const LocationSettings = z.object({
  name: z.string().trim().min(2).max(120),
  notifyEmail: z.email().max(254),
  inboundEnabled: z.boolean(),
  /** Indicaciones libres para las respuestas (tono, firma, qué ofrecer). */
  brandTone: z.string().trim().max(500).optional().default(""),
});
export type LocationSettings = z.infer<typeof LocationSettings>;

export function getLocation(tenantId: string, id: string, db?: Db) {
  return forTenant(
    tenantId,
    async (tx) => {
      const [l] = await tx.select().from(schema.locations).where(eq(schema.locations.id, id));
      return l ?? null;
    },
    db,
  );
}

/** Cambia la configuración de un local del tenant activo (RLS impide tocar locales ajenos). */
export function updateLocation(
  input: { tenantId: string; userId: string; id: string; settings: LocationSettings },
  db?: Db,
): Promise<boolean> {
  const { tenantId, settings: s } = input;
  return forTenant(
    tenantId,
    async (tx) => {
      const rows = await tx
        .update(schema.locations)
        .set({
          name: s.name,
          notifyEmail: s.notifyEmail.trim().toLowerCase(),
          inboundEnabled: s.inboundEnabled,
          brandTone: s.brandTone || null,
          updatedAt: new Date(),
        })
        .where(eq(schema.locations.id, input.id))
        .returning({ id: schema.locations.id });
      if (rows.length === 0) return false;
      await tx.insert(schema.auditLog).values({
        tenantId,
        userId: input.userId,
        action: "location.updated",
        detail: { locationId: input.id, inboundEnabled: s.inboundEnabled },
      });
      return true;
    },
    db,
  );
}
