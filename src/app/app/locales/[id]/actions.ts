"use server";
import { redirect } from "next/navigation";
import { LocationSettings, updateLocation } from "@/lib/locations";
import { requireTenant } from "@/lib/session";

export async function saveLocation(id: string, formData: FormData) {
  const { user, tenant } = await requireTenant();
  if (tenant.role === "viewer") redirect(`/app/locales/${id}?error=permiso`);
  const parsed = LocationSettings.safeParse({
    name: formData.get("name"),
    notifyEmail: formData.get("notifyEmail"),
    inboundEnabled: formData.get("inboundEnabled") === "on",
    brandTone: formData.get("brandTone") ?? "",
  });
  if (!parsed.success) redirect(`/app/locales/${id}?error=datos`);
  const ok = await updateLocation({ tenantId: tenant.id, userId: user.id, id, settings: parsed.data });
  if (!ok) redirect("/app/locales");
  redirect(`/app/locales/${id}?ok=1`);
}
