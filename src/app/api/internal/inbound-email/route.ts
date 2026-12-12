import { LlmError } from "@/server/ai/llm";
import { isInternalRequest, unauthorized } from "@/server/internal-auth";
import { InboundEmail, processInboundEmail } from "@/server/reviews/inbound";

export const dynamic = "force-dynamic";

/** n8n reenvía cada email de la casilla de reseñas: { messageId, from, to[], subject, date, text } */
export async function POST(req: Request) {
  if (!isInternalRequest(req)) return unauthorized();
  const parsed = InboundEmail.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "body inválido" }, { status: 400 });
  try {
    const outcome = await processInboundEmail(parsed.data);
    // ai_unavailable: 503 para que n8n reintente más tarde.
    return Response.json(outcome, { status: outcome.status === "ai_unavailable" ? 503 : 200 });
  } catch (e) {
    // Cupo de la IA agotado o caída temporal: n8n reintenta más tarde.
    if (e instanceof LlmError && (e.status === 429 || e.status >= 500))
      return Response.json({ status: "ai_unavailable" }, { status: 503 });
    console.error("[inbound-email]", e);
    return Response.json({ error: "error procesando el email" }, { status: 500 });
  }
}
