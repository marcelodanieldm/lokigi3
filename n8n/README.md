# Flujos de n8n

Acá se guardan exportados los flujos de n8n (`n8n export:workflow --all --separate --output=/workflows`),
para poder reconstruir el sistema desde cero (RNF-OPE-02). n8n nunca toca la base de Lokigi3:
llama a la API interna de la app con `LOKIGI_INTERNAL_TOKEN`.

## Flujos que usa el MVP

1. **Reseñas por email** (IMAP Email Trigger sobre la casilla `INBOUND_EMAIL` → HTTP Request
   `POST /api/internal/inbound-email` con `{ messageId, from, to, subject, date, text }`). Si la respuesta es 503,
   reintentar más tarde; si es 200, marcar el email como leído.
2. **Reloj de la cola** (Schedule Trigger cada minuto → HTTP Request `POST /api/internal/jobs/run`).
   La app hace el trabajo (respuesta sugerida y avisos); n8n solo la despierta.

Las dos llamadas llevan el header `Authorization: Bearer <INTERNAL_API_TOKEN>`.
