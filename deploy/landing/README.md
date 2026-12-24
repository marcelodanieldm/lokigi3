# Landing de Lokigi3

Sitio estático en https://lokigi3.dmglobal.tech.

- Los archivos están en `site/`: `index.html`, `estilos.css` y `privacidad/index.html`. Las ilustraciones son SVG dentro del HTML, sin imágenes externas.
- "Probar gratis" apunta al formulario de n8n `/form/lokigi3-alta`. "Auditar mi perfil" va a `auditoria/index.html`: el cliente busca su negocio con sugerencias de Google Maps (webhook `lokigi3-sugerir`, flujo 09) y la página pide la auditoría con el lugar elegido (webhook `lokigi3-auditoria-web`, flujo 04). El formulario `/form/lokigi3-auditoria` queda como alternativa.

## Publicar un cambio

La API de Docker de Hostinger no permite `build`, no puede bajar archivos del repo (es privado) y acepta compose de hasta 8.192 caracteres. Por eso el sitio viaja comprimido y partido:

1. Cambiá lo que haga falta en `site/` y corré `npm run landing:compose`. Se regeneran `parte-NN.yml` y `docker-compose.yml` (un test falla si quedaron desactualizados).
2. En el VPS, creá o reemplazá un proyecto Docker por cada parte: `lokigi3-landing-p01` con `parte-01.yml`, `lokigi3-landing-p02` con `parte-02.yml`, etc. Cada uno escribe su parte en el volumen `lokigi3-landing-sitio` y termina.
3. Reemplazá el proyecto `lokigi3-landing` con `docker-compose.yml`. Al arrancar junta las partes, las descomprime y las sirve con nginx. Si falta alguna parte, el contenedor no arranca y lo dice en el log.
