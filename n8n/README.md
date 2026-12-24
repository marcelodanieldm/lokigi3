# Flujos de n8n

Acá se guardan exportados los flujos de n8n (`n8n export:workflow --all --separate --output=/workflows`),
para poder reconstruir el sistema desde cero (RNF-OPE-02). n8n nunca toca la base de Lokigi3:
llama a la API interna de la app con `LOKIGI_INTERNAL_TOKEN`.

## Flujos que usa el MVP

1. Las reseñas por email **no pasan por n8n**: las recibe el servicio `smtp-in` (ver `services/smtp-in`), que
   llama a `POST /api/internal/inbound-email`. Si la app responde 5xx, contesta 451 y el remitente reintenta.
2. **Reloj de la cola** (Schedule Trigger cada minuto → HTTP Request `POST /api/internal/jobs/run`).
   La app hace el trabajo (respuesta sugerida y avisos); n8n solo la despierta.

La llamada lleva el header `Authorization: Bearer <INTERNAL_API_TOKEN>`.

## Versión simple (sin la app)

`simple/` tiene Lokigi3 completo armado solo con n8n + Google Sheet + Gmail/IMAP + Gemini + Telegram + Mercado Pago.
Ver [simple/README.md](simple/README.md).
