import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** La API interna (/api/internal/*) solo la usa n8n, con un token de servicio. */
export function isInternalRequest(req: Request): boolean {
  const expected = process.env.INTERNAL_API_TOKEN;
  if (!expected || expected.length < 32) return false;
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return timingSafeEqual(digest(token), digest(expected));
}

export function unauthorized() {
  return Response.json({ error: "unauthorized" }, { status: 401 });
}
