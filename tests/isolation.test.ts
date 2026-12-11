/**
 * HU-23: prueba de aislamiento. Crea dos tenants y verifica que ninguno ve ni
 * puede tocar los datos del otro. Corre en CI contra un Postgres real, con el
 * mismo rol (lokigi_app) que usa la app. Si falla, el deploy se frena.
 */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, forTenant, forUser, schema, type Db } from "@/db";
import { createTenant, listUserTenants } from "@/lib/tenants";

let db: Db;
const run = randomUUID().slice(0, 8);
const userA = `test-a-${run}`;
const userB = `test-b-${run}`;
let tenantA: string;
let tenantB: string;

beforeAll(async () => {
  db = createDb(process.env.DATABASE_URL);
  await db.insert(schema.user).values([
    { id: userA, name: "Dueña A", email: `${userA}@example.com` },
    { id: userB, name: "Dueño B", email: `${userB}@example.com` },
  ]);
  tenantA = await createTenant({ userId: userA, name: "Parrilla A", country: "AR" }, db);
  tenantB = await createTenant({ userId: userB, name: "Café B", country: "MX" }, db);

  for (const [tenantId, name] of [
    [tenantA, "Local A"],
    [tenantB, "Local B"],
  ] as const) {
    await forTenant(
      tenantId,
      async (tx) => {
        const [loc] = await tx
          .insert(schema.locations)
          .values({ tenantId, name })
          .returning({ id: schema.locations.id });
        await tx.insert(schema.reviews).values({
          tenantId,
          locationId: loc.id,
          externalId: `${run}-${tenantId}`,
          stars: 5,
          body: `Reseña de ${name}`,
          reviewedAt: new Date(),
        });
        await tx.insert(schema.jobs).values({ tenantId, type: "analyze_review" });
      },
      db,
    );
  }
});

afterAll(async () => {
  // Limpieza con el rol de la app: cada tenant borra lo suyo.
  for (const t of [tenantA, tenantB]) {
    if (t) await forTenant(t, (tx) => tx.delete(schema.tenants).where(eq(schema.tenants.id, t)), db);
  }
  await db.delete(schema.user).where(sql`${schema.user.id} in (${userA}, ${userB})`);
});

const tenantTables = {
  tenants: schema.tenants,
  memberships: schema.memberships,
  locations: schema.locations,
  reviews: schema.reviews,
  jobs: schema.jobs,
  audit_log: schema.auditLog,
};

describe("aislamiento de tenants (RLS)", () => {
  it("la app no se conecta como superusuario ni con BYPASSRLS", async () => {
    const [role] = await db.execute<{ rolsuper: boolean; rolbypassrls: boolean }>(
      sql`select rolsuper, rolbypassrls from pg_roles where rolname = current_user`,
    );
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it("sin contexto de tenant no se ve ninguna fila de clientes", async () => {
    for (const table of Object.values(tenantTables)) {
      const rows = await db.select().from(table);
      expect(rows).toHaveLength(0);
    }
  });

  for (const [name, table] of Object.entries(tenantTables)) {
    it(`${name}: cada tenant ve solo lo suyo`, async () => {
      for (const [mine, other] of [
        [tenantA, tenantB],
        [tenantB, tenantA],
      ]) {
        const rows = await forTenant(mine, (tx) => tx.select().from(table), db);
        expect(rows.length).toBeGreaterThan(0);
        for (const row of rows as Record<string, unknown>[]) {
          const owner = name === "tenants" ? row.id : row.tenantId;
          expect(owner).toBe(mine);
          expect(owner).not.toBe(other);
        }
      }
    });
  }

  it("no se puede insertar una fila con el tenant_id de otro", async () => {
    await expect(
      forTenant(
        tenantA,
        (tx) => tx.insert(schema.locations).values({ tenantId: tenantB, name: "Intruso" }),
        db,
      ),
    ).rejects.toThrow();
  });

  it("no se puede modificar ni borrar datos de otro tenant", async () => {
    const updated = await forTenant(
      tenantA,
      (tx) =>
        tx
          .update(schema.reviews)
          .set({ body: "hackeado" })
          .where(eq(schema.reviews.tenantId, tenantB))
          .returning(),
      db,
    );
    expect(updated).toHaveLength(0);
    const deleted = await forTenant(
      tenantA,
      (tx) => tx.delete(schema.locations).where(eq(schema.locations.tenantId, tenantB)).returning(),
      db,
    );
    expect(deleted).toHaveLength(0);
    const still = await forTenant(tenantB, (tx) => tx.select().from(schema.locations), db);
    expect(still).toHaveLength(1);
  });

  it("el selector de tenants devuelve solo los del usuario", async () => {
    const a = await listUserTenants(userA, db);
    expect(a.map((t) => t.id)).toEqual([tenantA]);
    expect(a[0]).toMatchObject({ role: "owner", status: "trial", planId: "esencial" });
    const b = await listUserTenants(userB, db);
    expect(b.map((t) => t.id)).toEqual([tenantB]);
  });

  it("un usuario no ve las membresías de otros tenants", async () => {
    const rows = await forUser(userA, (tx) => tx.select().from(schema.memberships), db);
    expect(rows.every((r) => r.userId === userA)).toBe(true);
  });

  it("la app no puede tomar trabajos de la cola directamente (solo el worker)", async () => {
    await expect(db.execute(sql`select * from claim_jobs(array['analyze_review'], 10)`)).rejects.toThrow();
  });
});
