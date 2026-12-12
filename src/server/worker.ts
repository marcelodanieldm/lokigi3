import { getDb, type Db } from "@/db";
import { createGemini, LlmError, type Llm } from "@/server/ai/llm";
import { claimJobs, finishJob } from "@/server/jobs";
import { createTelegram, type Telegram } from "@/server/notify/telegram";
import { draftReply, notifyReview } from "@/server/reviews/reply";

export const WORKER_TYPES = ["draft_reply", "notify_review"];

/**
 * Corre una tanda de trabajos dentro de la app. n8n solo hace de reloj: llama a
 * /api/internal/jobs/run cada minuto. Sin clave de IA, los draft_reply quedan en cola.
 */
export async function runJobs(
  limit = 10,
  deps: { db?: Db; llm?: Llm | null; telegram?: Telegram | null } = {},
) {
  const db = deps.db ?? getDb();
  const llm = deps.llm === undefined ? createGemini() : deps.llm;
  const telegram = deps.telegram === undefined ? createTelegram() : deps.telegram;
  const types = llm ? WORKER_TYPES : WORKER_TYPES.filter((t) => t !== "draft_reply");
  const jobs = await claimJobs(types, limit, db);
  const summary = { done: 0, error: 0, rate_limited: 0 };

  for (const job of jobs) {
    const reviewId = String(job.payload.reviewId ?? "");
    try {
      if (!job.tenantId || !reviewId) throw new Error("payload inválido");
      if (job.type === "draft_reply") await draftReply(job.tenantId, reviewId, { db, llm: llm! });
      else await notifyReview(job.tenantId, reviewId, { db, telegram });
      await finishJob(job.id, "done", undefined, db);
      summary.done++;
    } catch (e) {
      const limited = e instanceof LlmError && e.status === 429;
      await finishJob(job.id, limited ? "rate_limited" : "error", String(e).slice(0, 500), db);
      summary[limited ? "rate_limited" : "error"]++;
    }
  }
  return { claimed: jobs.length, ...summary };
}
