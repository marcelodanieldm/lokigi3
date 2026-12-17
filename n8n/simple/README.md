# Lokigi3 versión simple (n8n + Google Sheet)

Lokigi3 entero armado con el n8n del VPS (`https://n8n.dmglobal.tech`), sin la app Next.js ni Postgres.
La app sigue en el repo para cuando haga falta un panel web; esta versión no la usa.

## Cómo funciona

| Paso | Qué hace | Flujo |
|---|---|---|
| Alta | El cliente llena el formulario `…/form/lokigi3-alta`. Queda una fila en **Clientes** (en prueba 14 días) y le llega un email con 2 pasos: reenviar los avisos de Google y abrir el bot de Telegram. | `01-alta-cliente.json` |
| Telegram | El link `t.me/<bot>?start=<código>` vincula su chat. `/id` devuelve el chat id (sirve para `adminChatId`). | `02-telegram-bot.json` |
| Reseñas | El dueño reenvía desde su Gmail los avisos de `businessprofile-noreply@google.com` a la casilla de Lokigi3. n8n la lee por IMAP, encuentra al cliente por su email, Gemini lee el aviso y escribe la respuesta con su tono, y se la manda por Telegram (o email) lista para copiar. Queda registro en **Reseñas**. También le reenvía al dueño el código de confirmación de Gmail. | `03-resenas.json` |
| Auditoría | Formulario público `…/form/lokigi3-auditoria`: busca el negocio con Places API, lo compara con 5 competidores a 2 km y manda un informe 0-100 por email. Máximo 3 por email por día. En **Auditorías** solo se guarda place_id y puntaje (política de Places). | `04-auditoria.json` |
| Cobro | Links de suscripción de Mercado Pago. El webhook consulta la suscripción a MP y marca al cliente `activo`, `pausado` o `baja`. | `05-mercadopago.json` |
| Vencimientos | Todos los días a las 9: aviso 3 días antes de que termine la prueba y, al vencer, pasa a `vencido` (deja de procesar sus reseñas). | `06-vencimientos.json` |
| Errores | Si cualquier flujo falla, te avisa por Telegram. | `00-errores.json` |

A Gemini (tier gratis) no le llegan datos personales: se sacan emails, teléfonos, links y el nombre de quien dejó la reseña.

## Planilla

[Lokigi3 · Clientes y reseñas](https://docs.google.com/spreadsheets/d/1mb1p1yK0ZkCcdNJE8Q_ZryT3FZGmpSGFqv07uqyT3Rc/edit) (ya creada, en el Drive de Marcelo).

- **Clientes**: `id, fecha_alta, nombre, negocio, direccion, maps_url, place_id, email, telegram_chat_id, codigo_telegram, tono, plan, estado, vence, mp_preapproval_id, notas`. `estado` es `prueba`, `activo`, `pausado`, `vencido` o `baja`; solo `prueba` y `activo` reciben respuestas. Se puede editar a mano (por ejemplo, extender `vence` o activar a alguien que pagó por transferencia).
- **Reseñas**: `fecha, cliente_id, negocio, estrellas, resena, respuesta, enviado_por, message_id`.
- **Auditorías**: `fecha, email, place_id, puntaje`.

No cambies los nombres de las pestañas ni de las columnas: los flujos los usan.

## Instalación

### 1. Credenciales en n8n (Credentials → Add credential)

Usá exactamente estos nombres, así cada nodo las encuentra:

| Nombre | Tipo | De dónde sale |
|---|---|---|
| `Lokigi3 Google (cuenta de servicio)` | Google Service Account API | Google Cloud, proyecto `lokigi3` → IAM → Cuentas de servicio → crear → clave JSON. Activá la API de Google Sheets y compartí la planilla con el email de la cuenta de servicio (como Editor). |
| `Lokigi3 casilla de reseñas (IMAP)` | IMAP | Gmail nuevo para Lokigi3 (ej. `lokigi3.resenas@gmail.com`), con verificación en 2 pasos y una **contraseña de aplicación**. Host `imap.gmail.com`, puerto 993, SSL. |
| `Lokigi3 envío de emails (SMTP)` | SMTP | Brevo (300 emails/día gratis) con remitente `hola@dmglobal.tech`: host `smtp-relay.brevo.com`, puerto 587. |
| `Lokigi3 bot de Telegram` | Telegram API | Token de un bot nuevo creado con @BotFather. |
| `Lokigi3 Gemini API key` | Header Auth | Name `x-goog-api-key`, Value = la clave de Google AI Studio. |
| `Lokigi3 Places API key` | Header Auth | Name `X-Goog-Api-Key`, Value = clave del proyecto `lokigi3` con Places API (New) activada (necesita facturación; el cupo gratis mensual alcanza para ~1.000 auditorías). |
| `Lokigi3 Mercado Pago` | Header Auth | Name `Authorization`, Value `Bearer <Access Token de producción>`. |

### 2. Importar los flujos

En n8n: **Create workflow → ⋯ → Import from file**, uno por cada `.json` de esta carpeta. Abrí cada nodo marcado en rojo y elegí la credencial (si n8n no la enganchó por nombre).

### 3. Completar el nodo `Config` de cada flujo

Todos tienen el mismo nodo `Config`. Valores a completar:

- `bandejaResenas`: el Gmail de Lokigi3 del paso 1.
- `botUsuario`: usuario del bot sin `@`.
- `adminChatId`: tu chat id (escribile `/id` al bot con el flujo 02 activo).
- `linkPagoEsencial`, `linkPagoPro`, `linkPagoAgencia`: links de los planes de suscripción de Mercado Pago (Tu negocio → Suscripciones → Crear plan). Poné "Esencial", "Pro" o "Agencia" en el nombre del plan: el flujo 05 lo usa para saber el plan.
- `sheetId` ya viene con la planilla creada. `geminiModelo`, `region` y `diasPrueba` tienen valores por defecto.

### 4. Activar

1. Activá `00-errores` y en **Settings** de cada uno de los otros flujos elegí `Lokigi3 · 00 Avisar errores` como *Error workflow*.
2. Activá 01 a 06.
3. En Mercado Pago → Tus integraciones → Webhooks, cargá `https://n8n.dmglobal.tech/webhook/lokigi3-mercadopago` con el evento **Planes y suscripciones**.
4. En la landing, apuntá "Probar gratis" a `https://n8n.dmglobal.tech/form/lokigi3-alta` y "Auditoría gratis" a `https://n8n.dmglobal.tech/form/lokigi3-auditoria`.

### 5. Probar

1. Llená el formulario de alta con tu propio Gmail.
2. Abrí el link de Telegram del email de bienvenida.
3. En tu Gmail, agregá el reenvío a la casilla de Lokigi3: el código te llega por email.
4. Reenviá a mano un aviso de reseña viejo de Google a la casilla: en 1 o 2 minutos te llega la respuesta sugerida por Telegram.

## Límites

- Aguanta bien hasta 50-100 clientes (cada flujo lee la pestaña Clientes completa).
- Sin panel web: el cliente cambia su tono o plan respondiendo el email, y vos editás la planilla.
- Los JSON se generan a mano; si cambiás un flujo en n8n, exportalo y reemplazá el archivo acá.
