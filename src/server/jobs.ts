import { sql } from "drizzle-orm";
import { getDb, schema, type Db, type Tx } from "@/db";

export type Job = typeof schema.jobs.$inferSelect;
export type JobOutcome = "done" | "error" | "rate_limited";

/** Encola un trabajo dentro de la transacción del tenant (respeta RLS). */
export async function enqueueJob(
  tx: Tx,
  job: { tenantId: string; type: string; payload?: Record<string, unknown>; runAfter?: Date },
) {
  const [row] = await tx
    .insert(schema.jobs)
    .values({ tenantId: job.tenantId, type: job.type, payload: job.payload ?? {}, runAfter: job.runAfter })
    .returning({ id: schema.jobs.id });
  return row.id;
}

type JobRow = {
  id: number | string;
  tenant_id: string | null;
  type: string;
  payload: Record<string, unknown>;
  attempts: number;
};

/** Toma hasta `limit` trabajos pendientes de esos tipos (de cualquier tenant). Tipos: [a-z_]. */
export async function claimJobs(types: string[], limit: number, db: Db = getDb()) {
  const rows = await db.execute<JobRow>(
    sql`select id, tenant_id, type, payload, attempts from claim_jobs(string_to_array(${types.join(",")}, ','), ${limit})`,
  );
  return rows.map((r) => ({
    id: Number(r.id),
    tenantId: r.tenant_id,
    type: r.type,
    payload: r.payload,
    attempts: r.attempts,
  }));
}

export async function finishJob(id: number, outcome: JobOutcome, error?: string, db: Db = getDb()) {
  const [row] = await db.execute<{ status: string; attempts: number; run_after: string }>(
    sql`select status, attempts, run_after from finish_job(${id}, ${outcome}, ${error ?? null})`,
  );
  return row;
}
