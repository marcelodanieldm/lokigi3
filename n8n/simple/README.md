# Lokigi3 versión simple (n8n + Google Sheet)

Lokigi3 entero armado con el n8n del VPS (`https://n8n.dmglobal.tech`), sin la app Next.js ni Postgres.
La app sigue en el repo para cuando haga falta un panel web; esta versión no la usa.

## Cómo funciona

| Paso | Qué hace | Flujo |
|---|---|---|
| Alta | El cliente llena el formulario `…/form/lokigi3-alta`. Queda una fila en **Clientes** (en prueba 14 días) y le llega un email con 2 pasos: reenviar los avisos de Google y abrir el bot de Telegram. | `01-alta-cliente.json` |
| Telegram | El link `t.me/<bot>?start=<código>` vincula su chat. `/id` devuelve el chat id (sirve para `adminChatId`). | `02-telegram-bot.json` |
| Reseñas | El dueño reenvía desde su Gmail los avisos de `businessprofile-noreply@google.com` a la casilla de Lokigi3. n8n la lee por IMAP, encuentra al cliente por su email, Gemini lee el aviso y escribe la respuesta con su tono, y se la manda por Telegram (o email) lista para copiar. Queda registro en **Reseñas**. También le reenvía al dueño el código de confirmación de Gmail. | `03-resenas.json` |
| Auditoría gratis | Página `https://lokigi3.dmglobal.tech/auditoria/` (español y portugués): mientras el cliente escribe le muestra sugerencias de lugares de Google Maps (flujo 09), elige el suyo y la página llama al webhook `lokigi3-auditoria-web`. Como alternativa queda el formulario `…/form/lokigi3-auditoria`, que busca con Places API y muestra hasta 3 coincidencias para que confirme. Después lo compara con 5 competidores a 2 km y manda por email el puntaje 0-100, las 3 mejoras principales, los títulos del resto y la oferta del informe completo con un botón de pago de Mercado Pago. Máximo 3 por email por día. | `04-auditoria.json` |
| Sugerencias al escribir | Webhook `lokigi3-sugerir` que usa la página de la auditoría: con 3 letras o más pide a Places Autocomplete hasta 5 lugares del país elegido. Usa un token de sesión que la auditoría reutiliza en el detalle del lugar, así Google cobra la búsqueda como un solo detalle. No guarda nada. | `09-sugerir.json` |
| Informe completo (pago) | Cuando Mercado Pago aprueba el pago, arma y manda el informe completo: posición aproximada en Maps para la búsqueda del rubro, tabla contra los 3 primeros de la zona, todas las mejoras, plan de 30 días y textos listos de Gemini (descripción, 4 publicaciones, mensajes para pedir reseñas, respuestas modelo, búsquedas clave), link y QR para pedir reseñas. Marca la fila como `entregado` y te avisa la venta por email. | `07-informe-pago.json` |
| Ver el informe en la web | La página `https://lokigi3.dmglobal.tech/informe/?id=…` (link que va en cada email y en la vuelta de Mercado Pago) pide el email con el que se hizo la auditoría y llama al webhook `lokigi3-ver`. Si no pagó muestra la parte gratis con el botón de pago; si pagó, el informe completo con los textos guardados. Los datos de Google se vuelven a consultar en cada visita. | `08-ver-informe.json` |
| Cobro | Links de suscripción de Mercado Pago. El webhook consulta la suscripción a MP y marca al cliente `activo`, `pausado` o `baja`. | `05-mercadopago.json` |
| Vencimientos | Todos los días a las 9: aviso 3 días antes de que termine la prueba y, al vencer, pasa a `vencido` (deja de procesar sus reseñas). | `06-vencimientos.json` |
| Errores | Si cualquier flujo falla, te avisa por email (`adminEmail`). | `00-errores.json` |

A Gemini (tier gratis) no le llegan datos personales: se sacan emails, teléfonos, links y el nombre de quien dejó la reseña.

## Planilla

[Lokigi3 · Clientes y reseñas](https://docs.google.com/spreadsheets/d/1mb1p1yK0ZkCcdNJE8Q_ZryT3FZGmpSGFqv07uqyT3Rc/edit) (ya creada, en el Drive de Marcelo).

- **Clientes**: `id, fecha_alta, nombre, negocio, direccion, maps_url, place_id, email, telegram_chat_id, codigo_telegram, tono, plan, estado, vence, mp_preapproval_id, notas`. `estado` es `prueba`, `activo`, `pausado`, `vencido` o `baja`; solo `prueba` y `activo` reciben respuestas. Se puede editar a mano (por ejemplo, extender `vence` o activar a alguien que pagó por transferencia).
- **Reseñas**: `fecha, cliente_id, negocio, estrellas, resena, respuesta, enviado_por, message_id`.
- **Auditorías**: `id, fecha, email, pais, place_id, puntaje, precio, estado, mp_pago_id, fecha_entrega, link_pago, textos`. `link_pago` es el link de Mercado Pago del informe gratis y `textos` el JSON de Gemini del informe pago (contenido nuestro, para la página del informe). `estado`: `ofrecido` (se mandó el gratis con link de pago), `sin_link` (falló Mercado Pago), `entregado`, `entregado_sin_textos` (falló Gemini: mandar los textos a mano). Solo se guarda el place_id de Google, no datos del lugar (política de Places); el informe pago vuelve a consultar Places.

No cambies los nombres de las pestañas ni de las columnas: los flujos los usan.

## Lanzamiento por etapas

**Etapa 1 (decidido 2026-12-18): solo la auditoría paga.** Alcanza con los flujos `00`, `04` y `07` y estas credenciales: cuenta de servicio de Google (planilla), SMTP, Places, Gemini y Mercado Pago (Argentina; Brasil cuando haya cuenta). Los avisos de venta y de errores te llegan por email a `adminEmail`. No hace falta el Gmail de reseñas ni el bot de Telegram.

**Etapa 2: suscripción de reseñas.** Suma los flujos `01`, `02`, `03`, `05` y `06`, el Gmail de reseñas (IMAP) y el bot de Telegram.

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
| `Lokigi3 Mercado Pago` | Header Auth | Cuenta de Mercado Pago **Argentina**: Name `Authorization`, Value `Bearer <Access Token de producción>`. Cobra en pesos. |
| `Lokigi3 Mercado Pago Brasil` | Header Auth | Igual, con el Access Token de una cuenta de Mercado Pago **Brasil** (cobra en reales). Mercado Pago no deja cobrar reales desde una cuenta argentina. Sin esta credencial, a los de Brasil les llega el informe gratis sin botón de pago. |

### 2. Importar los flujos

En n8n: **Create workflow → ⋯ → Import from file**, uno por cada `.json` de esta carpeta. Abrí cada nodo marcado en rojo y elegí la credencial (si n8n no la enganchó por nombre).

### 3. Completar el nodo `Config` de cada flujo

Todos tienen el mismo nodo `Config`. Valores a completar:

- `bandejaResenas`: el Gmail de Lokigi3 del paso 1.
- `botUsuario`: usuario del bot sin `@`.
- `adminEmail`: dónde te llegan los avisos de ventas y errores (por defecto hola@dmglobal.tech).
- `adminChatId`: tu chat id (etapa 2; escribile `/id` al bot con el flujo 02 activo).
- `linkPagoEsencial`, `linkPagoPro`, `linkPagoAgencia`: links de los planes de suscripción de Mercado Pago (Tu negocio → Suscripciones → Crear plan). Poné "Esencial", "Pro" o "Agencia" en el nombre del plan: el flujo 05 lo usa para saber el plan.
- `modoPrueba`: `si` mientras Mercado Pago use credenciales de prueba. Los links de pago salen en modo sandbox, no se manda el email del comprador a Mercado Pago, los asuntos llevan `[PRUEBA]` y en la planilla el estado termina en `_prueba`. Para pagar usá un usuario comprador de prueba y las tarjetas de prueba de Mercado Pago (Tus integraciones → Cuentas de prueba). Al salir a vender: cambiá las credenciales por las de producción y poné `no`.
- `precioInformeUSD`: precio del informe completo en dólares (12). Se convierte cada vez con la cotización del día de open.er-api.com: pesos redondeados a la centena para Argentina y otros países, reales terminados en ,90 para Brasil.
- `tasaARSRespaldo`, `tasaBRLRespaldo`: pesos y reales por dólar a usar solo si la cotización no responde.
- `sheetId` ya viene con la planilla creada. `geminiModelo`, `region` y `diasPrueba` tienen valores por defecto.

### 4. Activar

1. Activá `00-errores` y en **Settings** de cada uno de los otros flujos elegí `Lokigi3 · 00 Avisar errores` como *Error workflow*.
2. Activá 01 a 06.
3. En Mercado Pago → Tus integraciones → Webhooks, cargá `https://n8n.dmglobal.tech/webhook/lokigi3-mercadopago` con el evento **Planes y suscripciones**. Los pagos del informe no necesitan configuración: cada link de pago trae su propia URL de aviso (`…/webhook/lokigi3-informe-pago`).
4. En la landing, apuntá "Probar gratis" a `https://n8n.dmglobal.tech/form/lokigi3-alta` y "Auditoría gratis" a `https://n8n.dmglobal.tech/form/lokigi3-auditoria`.

### 5. Probar

1. Llená el formulario de alta con tu propio Gmail.
2. Abrí el link de Telegram del email de bienvenida.
3. En tu Gmail, agregá el reenvío a la casilla de Lokigi3: el código te llega por email.
4. Reenviá a mano un aviso de reseña viejo de Google a la casilla: en 1 o 2 minutos te llega la respuesta sugerida por Telegram.
5. Pedí una auditoría con tu email, pagá el informe con el botón (podés subir `precioInformeUSD` a 1 para la prueba) y revisá que llegue el informe completo y que la fila quede en `entregado`.

## Límites

- Aguanta bien hasta 50-100 clientes (cada flujo lee la pestaña Clientes completa).
- Sin panel web: el cliente cambia su tono o plan respondiendo el email, y vos editás la planilla.
- Los JSON se generan a mano; si cambiás un flujo en n8n, exportalo y reemplazá el archivo acá.
