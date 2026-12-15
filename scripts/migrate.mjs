// Aplica las migraciones con el rol dueño de las tablas (no con lokigi_app).
// Se corre al arrancar el contenedor de la app y en CI.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DATABASE_URL_OWNER;
if (!url) {
  console.error("Falta DATABASE_URL_OWNER");
  process.exit(1);
}
const client = postgres(url, { max: 1, onnotice: () => {} });

// En el VPS no hay script de init de Postgres: el rol de la app se crea (o se le actualiza la clave) acá.
// Sin superusuario ni BYPASSRLS, así RLS aplica siempre.
const appPassword = process.env.APP_DB_PASSWORD;
if (appPassword) {
  const pw = appPassword.replaceAll("'", "''");
  const [{ exists }] = await client`select exists(select 1 from pg_roles where rolname = 'lokigi_app') as exists`;
  await client.unsafe(
    exists
      ? `ALTER ROLE lokigi_app LOGIN PASSWORD '${pw}' NOSUPERUSER NOBYPASSRLS`
      : `CREATE ROLE lokigi_app LOGIN PASSWORD '${pw}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`,
  );
  const [{ db }] = await client`select current_database() as db`;
  await client.unsafe(`GRANT CONNECT ON DATABASE "${db}" TO lokigi_app`);
}
await migrate(drizzle(client), { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
await client.end();
console.log("Migraciones aplicadas");
