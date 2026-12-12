import { isInternalRequest, unauthorized } from "@/server/internal-auth";
import { runJobs } from "@/server/worker";

export const dynamic = "force-dynamic";

/** n8n lo llama cada minuto (Schedule Trigger → HTTP Request) para procesar la cola. */
export async function POST(req: Request) {
  if (!isInternalRequest(req)) return unauthorized();
  return Response.json(await runJobs());
}
