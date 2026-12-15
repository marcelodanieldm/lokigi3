# Publicar Lokigi3 en el VPS de Hostinger

El VPS es compartido con DM Global: no se tocan otros proyectos ni registros DNS existentes.
La API de Docker de Hostinger no permite `build:`, por eso hay dos proyectos:

| Proyecto | Archivo | Qué hace |
| --- | --- | --- |
| `lokigi3-build` | `build.compose.yml` | Clona el repo privado con una deploy key de solo lectura y arma `lokigi3-app:latest` en el VPS. Corre y termina. |
| `lokigi3-app` | `docker-compose.yml` | Postgres propio (`lokigi3-db`), la app detrás de Traefik y `smtp-in` en el puerto 25. |

## DNS (solo registros nuevos en dmglobal.tech)
- `A app.lokigi3` → IP del VPS (la app).
- `MX lokigi3` → `lokigi3.dmglobal.tech` prioridad 10 (correo entrante de `resenas@lokigi3.dmglobal.tech`).

## Variables
`lokigi3-build`: `DEPLOY_KEY` (llave privada en una línea, con `|` en lugar de saltos de línea).

`lokigi3-app` (las de servicio se generan con `openssl rand -hex 24/32`):
- `DOMAIN=app.lokigi3.dmglobal.tech`, `INBOUND_EMAIL=resenas@lokigi3.dmglobal.tech`
- `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `BETTER_AUTH_SECRET`, `INTERNAL_API_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`
- Del dueño de la cuenta: `GEMINI_API_KEY`, `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_USER`, `SMTP_PASS`,
  `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, y más adelante `PLACES_API_KEY`.

## Actualizar a una versión nueva
1. Reiniciar `lokigi3-build` (vuelve a clonar `main` y arma la imagen).
2. Actualizar `lokigi3-app`. Las migraciones corren solas al arrancar la app.

## Después del primer arranque
- n8n: flujo con Schedule Trigger cada minuto → `POST https://app.lokigi3.dmglobal.tech/api/internal/jobs/run`
  con `Authorization: Bearer <INTERNAL_API_TOKEN>`.
- Telegram: `setWebhook` a `https://app.lokigi3.dmglobal.tech/api/telegram/webhook` con `secret_token`.
