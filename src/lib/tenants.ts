import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { forTenant, forUser, type Db, schema } from "@/db";
import { COUNTRIES, type CountryCode } from "./countries";

const TRIAL_DAYS = 14;

export type TenantSummary = {
  id: string;
  name: string;
  role: (typeof schema.memberRole.enumValues)[number];
  status: (typeof schema.tenantStatus.enumValues)[number];
  planId: string;
  trialUntil: Date | null;
};

/** Tenants donde el usuario es miembro (para el selector). */
export function listUserTenants(userId: string, db?: Db): Promise<TenantSummary[]> {
  return forUser(
    userId,
    (tx) =>
      tx
        .select({
          id: schema.tenants.id,
          name: schema.tenants.name,
          role: schema.memberships.role,
          status: schema.tenants.status,
          planId: schema.tenants.planId,
          trialUntil: schema.tenants.trialUntil,
        })
        .from(schema.memberships)
        .innerJoin(schema.tenants, eq(schema.tenants.id, schema.memberships.tenantId))
        .where(eq(schema.memberships.userId, userId))
        .orderBy(schema.tenants.createdAt),
    db,
  );
}

/**
 * Alta de un negocio (RF-ONB-08): tenant en trial por 14 días con el plan
 * Esencial, moneda del país y el usuario como owner.
 */
export async function createTenant(
  input: { userId: string; name: string; country: CountryCode },
  db?: Db,
): Promise<string> {
  const id = randomUUID();
  const trialUntil = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
  await forTenant(
    id,
    async (tx) => {
      await tx.insert(schema.tenants).values({
        id,
        name: input.name.trim(),
        country: input.country,
        currency: COUNTRIES[input.country].currency,
        planId: "esencial",
        status: "trial",
        trialUntil,
        onboardingStep: 2,
      });
      await tx.insert(schema.memberships).values({ tenantId: id, userId: input.userId, role: "owner" });
      await tx.insert(schema.auditLog).values({
        tenantId: id,
        userId: input.userId,
        action: "tenant.created",
        detail: { country: input.country },
      });
    },
    db,
  );
  return id;
}
