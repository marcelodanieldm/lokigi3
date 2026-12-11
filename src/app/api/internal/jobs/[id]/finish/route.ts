import { z } from "zod";
import { isInternalRequest, unauthorized } from "@/server/internal-auth";
import { finishJob } from "@/server/jobs";

export const dynamic = "force-dynamic";

const Body = z.object({
  outcome: z.enum(["done", "error", "rate_limited"]),
  error: z.string().max(2000).optional(),
});

/** n8n informa el resultado: POST { outcome: "done" | "error" | "rate_limited", error? } */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isInternalRequest(req)) return unauthorized();
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "id inválido" }, { status: 400 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "body inválido" }, { status: 400 });
  try {
    const job = await finishJob(id, parsed.data.outcome, parsed.data.error);
    return Response.json({ job });
  } catch {
    return Response.json({ error: "el trabajo no existe o no está en curso" }, { status: 409 });
  }
}
