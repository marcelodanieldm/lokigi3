import { z } from "zod";
import { isInternalRequest, unauthorized } from "@/server/internal-auth";
import { claimJobs } from "@/server/jobs";

export const dynamic = "force-dynamic";

const Body = z.object({
  types: z.array(z.string().regex(/^[a-z_]+$/)).min(1).max(20),
  limit: z.number().int().min(1).max(50).default(20),
});

/** n8n pide trabajos: POST { types: ["analyze_review"], limit: 20 } */
export async function POST(req: Request) {
  if (!isInternalRequest(req)) return unauthorized();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "body inválido" }, { status: 400 });
  const jobs = await claimJobs(parsed.data.types, parsed.data.limit);
  return Response.json({ jobs });
}
