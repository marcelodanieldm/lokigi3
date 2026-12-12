import { count, eq } from "drizzle-orm";
import { forTenant, schema, type Db } from "@/db";

export type AddLocationResult = { ok: true; id: string } | { ok: false; reason: "plan_limit" };

export function listLocations(tenantId: string, db?: Db) {
  return forTenant(
    tenantId,
    (tx) =>
      tx
        .select({ id: schema.locations.id, name: schema.locations.name, notifyEmail: schema.locations.notifyEmail })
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
