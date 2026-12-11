# Lokigi3

SaaS multitenant para PyMEs de LATAM que monitorea y mejora la atención al cliente en las reseñas de
Google Business Profile. Monolito modular: Next.js + Postgres con Row Level Security + n8n, todo en un
VPS con Docker Compose y costo fijo casi nulo.

## Cómo está armado

| Pieza | Dónde |
| --- | --- |
| App web y API (Next.js, App Router) | `src/app` |
| Esquema de la base (Drizzle) | `src/db/schema.ts` |
| Migraciones (incluye RLS, cola y planes) | `drizzle/` |
| Acceso a datos por tenant | `src/db/index.ts` → `forTenant()` y `forUser()` |
| Login sin contraseña (Better Auth: email mágico y Google) | `src/lib/auth.ts` |
| Prueba de aislamiento entre tenants (HU-23) | `tests/isolation.test.ts` |
| Servicios del VPS (Caddy, app, Postgres, n8n) | `docker-compose.yml`, `docker/` |

### Reglas de aislamiento

- La app se conecta con el rol `lokigi_app`, que no es superusuario ni tiene `BYPASSRLS`.
- Toda tabla con datos de un cliente tiene `tenant_id` y RLS forzado. Sin contexto devuelve 0 filas.
- Para leer o escribir datos de un cliente se usa **siempre** `forTenant(tenantId, tx => …)`. El
  `tenantId` sale de la sesión (validado contra las membresías), nunca de un parámetro del navegador.
- Las migraciones corren con el rol dueño (`DATABASE_URL_OWNER`); la app nunca lo usa.
- El worker toma trabajos de la cola con la función `claim_jobs()`, no con un rol que saltee RLS.
- n8n no toca la base de Lokigi3: tiene su propia base y habla con la app por la API interna.

## Desarrollo local

```sh
docker compose -f compose.dev.yml up -d          # Postgres en 127.0.0.1:5432
npm install
export DATABASE_URL_OWNER=postgres://lokigi:lokigi@localhost:5432/lokigi
export DATABASE_URL=postgres://lokigi_app:app@localhost:5432/lokigi
export BETTER_AUTH_SECRET=$(openssl rand -hex 32) BETTER_AUTH_URL=http://localhost:3000
npm run db:migrate
npm test                                          # prueba de aislamiento
npm run dev
```

Sin `SMTP_HOST`, el link de login se imprime en la consola.

Si cambiás `src/db/schema.ts`: `npm run db:generate` y commiteá la migración nueva.

## Deploy en el VPS

```sh
cp .env.example .env      # completar claves y dominios
docker compose up -d --build
```

Los dominios de `DOMAIN` y `N8N_DOMAIN` tienen que apuntar al VPS; Caddy saca los certificados solo.
El editor de n8n no queda público: se entra por túnel SSH (`ssh -L 5678:127.0.0.1:5678 vps`) o
Tailscale. Solo los webhooks de n8n (`/webhook/*`) pasan por Caddy.

## Documentos

- [Arquitectura](https://claude.ai/artifact/DHoCbqKk23t4f9sNswd4kd)
- [Requisitos, historias de usuario y MVP](https://claude.ai/artifact/L5pp7WvBhjf1BwRHSseZLo)
- [Features y precios](https://claude.ai/artifact/4oySRA7yNx9kGZcbyJCP8i)
