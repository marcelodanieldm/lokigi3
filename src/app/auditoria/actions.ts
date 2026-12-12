"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { runAudit } from "@/server/audit/run";

function clientIp(h: Headers) {
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

export async function startAudit(formData: FormData) {
  const placeId = String(formData.get("placeId") ?? "");
  const email = String(formData.get("email") ?? "");
  const q = String(formData.get("q") ?? "");
  const r = await runAudit({ placeId, email, ip: clientIp(await headers()) });
  if (r.ok) redirect(`/auditoria/${r.id}`);
  redirect(`/auditoria?q=${encodeURIComponent(q)}&error=${r.reason}`);
}
