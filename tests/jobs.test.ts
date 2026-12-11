/** HU-21: cola de trabajos en Postgres (claim, reintentos, 429, trabados). */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, forTenant, schema, type Db } from "@/db";
import { createTenant } from "@/lib/tenants";
import { claimJobs, enqueueJob, finishJob } from "@/server/jobs";

let db: Db;
const run = randomUUID().slice(0, 8);
const type = `test_${run.replace(/[^a-z]/g, "x")}`;
const userId = `test-jobs-${run}`;
let tenantId: string;

beforeAll(async () => {
  db = createDb(process.env.DATABASE_URL);
  await db.insert(schema.user).values({ id: userId, name: "Jobs", email: `${userId}@example.com` });
  tenantId = await createTenant({ userId, name: "Negocio jobs", country: "AR" }, db);
});

afterAll(async () => {
  await forTenant(tenantId, (tx) => tx.delete(schema.tenants).where(eq(schema.tenants.id, tenantId)), db);
  await db.delete(schema.user).where(eq(schema.user.id, userId));
});

const getJob = (id: number) =>
  forTenant(tenantId, async (tx) => (await tx.select().from(schema.jobs).where(eq(schema.jobs.id, id)))[0], db);

describe("cola de trabajos", () => {
  it("un trabajo se toma una sola vez y se marca terminado", async () => {
    const id = await forTenant(tenantId, (tx) => enqueueJob(tx, { tenantId, type, payload: { a: 1 } }), db);
    const [first, second] = await Promise.all([claimJobs([type], 5, db), claimJobs([type], 5, db)]);
    const claimed = [...first, ...second];
    expect(claimed).toHaveLength(1);
    expect(claimed[0]).toMatchObject({ id, tenantId, type, payload: { a: 1 }, attempts: 1 });
    await finishJob(id, "done", undefined, db);
    expect((await getJob(id)).status).toBe("done");
  });

  it("los errores se reintentan con espera y al tercer intento queda failed", async () => {
    const id = await forTenant(tenantId, (tx) => enqueueJob(tx, { tenantId, type }), db);
    for (let attempt = 1; attempt <= 3; attempt++) {
      // Adelanta el reloj del trabajo para no esperar la espera exponencial.
      await forTenant(tenantId, (tx) => tx.update(schema.jobs).set({ runAfter: new Date(0) }).where(eq(schema.jobs.id, id)), db);
      const [job] = await claimJobs([type], 1, db);
      expect(job.attempts).toBe(attempt);
      const res = await finishJob(id, "error", `falló ${attempt}`, db);
      expect(res.status).toBe(attempt < 3 ? "pending" : "failed");
    }
    const job = await getJob(id);
    expect(job.lastError).toBe("falló 3");
    expect(await claimJobs([type], 5, db)).toHaveLength(0);
  });

  it("un 429 de Google reprograma sin contar como intento", async () => {
    const id = await forTenant(tenantId, (tx) => enqueueJob(tx, { tenantId, type }), db);
    await claimJobs([type], 1, db);
    const res = await finishJob(id, "rate_limited", "429", db);
    expect(res).toMatchObject({ status: "pending", attempts: 0 });
    expect(new Date(res.run_after).getTime()).toBeGreaterThan(Date.now() + 4 * 60_000);
  });

  it("los trabajos trabados vuelven a la cola", async () => {
    const id = await forTenant(tenantId, (tx) => enqueueJob(tx, { tenantId, type: `${type}_stuck` }), db);
    await claimJobs([`${type}_stuck`], 1, db);
    await forTenant(
      tenantId,
      (tx) => tx.update(schema.jobs).set({ lockedAt: new Date(Date.now() - 3_600_000) }).where(eq(schema.jobs.id, id)),
      db,
    );
    const [{ n }] = await db.execute<{ n: number }>(sql`select requeue_stuck_jobs(15) as n`);
    expect(n).toBeGreaterThanOrEqual(1);
    expect((await getJob(id)).status).toBe("pending");
  });

  it("no se puede terminar un trabajo que no está en curso", async () => {
    const id = await forTenant(tenantId, (tx) => enqueueJob(tx, { tenantId, type: `${type}_idle` }), db);
    await expect(finishJob(id, "done", undefined, db)).rejects.toThrow();
  });
});
