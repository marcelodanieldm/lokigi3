"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isCountry } from "@/lib/countries";
import { ACTIVE_TENANT_COOKIE, requireUser } from "@/lib/session";
import { createTenant } from "@/lib/tenants";

const Input = z.object({
  name: z.string().trim().min(2).max(120),
  country: z.string().refine(isCountry),
});

export async function createBusiness(formData: FormData) {
  const user = await requireUser();
  const parsed = Input.safeParse({ name: formData.get("name"), country: formData.get("country") });
  if (!parsed.success || !isCountry(parsed.data.country)) redirect("/onboarding?error=1");
  const tenantId = await createTenant({
    userId: user.id,
    name: parsed.data.name,
    country: parsed.data.country,
  });
  (await cookies()).set(ACTIVE_TENANT_COOKIE, tenantId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  redirect("/app");
}
