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
await migrate(drizzle(client), { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
await client.end();
console.log("Migraciones aplicadas");
