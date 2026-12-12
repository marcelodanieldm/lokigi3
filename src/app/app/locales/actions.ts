"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { addLocation } from "@/lib/locations";
import { requireTenant } from "@/lib/session";

const Input = z.object({
  name: z.string().trim().min(2).max(120),
  notifyEmail: z.email().max(254),
});

export async function createLocation(formData: FormData) {
  const { user, tenant } = await requireTenant();
  if (tenant.role === "viewer") redirect("/app/locales?error=permiso");
  const parsed = Input.safeParse({ name: formData.get("name"), notifyEmail: formData.get("notifyEmail") });
  if (!parsed.success) redirect("/app/locales?error=datos");
  const r = await addLocation({ tenantId: tenant.id, userId: user.id, ...parsed.data });
  if (!r.ok) redirect("/app/locales?error=plan");
  redirect("/app/locales?ok=1");
}
