import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";
import { listUserTenants, type TenantSummary } from "./tenants";

export const ACTIVE_TENANT_COOKIE = "lokigi_tenant";

export async function getCurrentUser() {
  const session = await getAuth().api.getSession({ headers: await headers() });
  return session?.user ?? null;
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/**
 * Tenant activo. La cookie solo indica la preferencia: siempre se valida contra
 * las membresías del usuario, así que nunca da acceso a un tenant ajeno.
 */
export async function requireTenant(): Promise<{
  user: Awaited<ReturnType<typeof requireUser>>;
  tenant: TenantSummary;
  tenants: TenantSummary[];
}> {
  const user = await requireUser();
  const tenants = await listUserTenants(user.id);
  if (tenants.length === 0) redirect("/onboarding");
  const preferred = (await cookies()).get(ACTIVE_TENANT_COOKIE)?.value;
  const tenant = tenants.find((t) => t.id === preferred) ?? tenants[0];
  return { user, tenant, tenants };
}
