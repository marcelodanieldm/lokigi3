import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as { lokigiSql?: postgres.Sql };

function connect(url: string) {
  return postgres(url, { max: Number(process.env.DB_POOL_MAX ?? 10) });
}

/** Cliente con el rol lokigi_app (RLS activo). Única conexión que usa la app. */
export function createDb(url = process.env.DATABASE_URL): Db {
  if (!url) throw new Error("Falta DATABASE_URL");
  const client =
    process.env.NODE_ENV === "production"
      ? connect(url)
      : (globalForDb.lokigiSql ??= connect(url));
  return drizzle(client, { schema, casing: "snake_case" });
}

let _db: Db | undefined;
/** Conexión perezosa, para que el build de Next no necesite base. */
export function getDb(): Db {
  return (_db ??= createDb());
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Única forma de leer o escribir datos de un cliente.
 * Abre una transacción y fija app.tenant_id: RLS filtra todo lo demás.
 * El tenantId tiene que salir de la sesión, nunca de un parámetro del navegador.
 */
export async function forTenant<T>(
  tenantId: string,
  fn: (tx: Tx) => Promise<T>,
  db: Db = getDb(),
): Promise<T> {
  if (!UUID_RE.test(tenantId)) throw new Error("tenantId inválido");
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
    return fn(tx);
  });
}

/**
 * Contexto de usuario sin tenant activo: sirve para listar sus tenants
 * (selector) antes de elegir uno.
 */
export async function forUser<T>(
  userId: string,
  fn: (tx: Tx) => Promise<T>,
  db: Db = getDb(),
): Promise<T> {
  if (!userId) throw new Error("userId vacío");
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return fn(tx);
  });
}

export { schema };
