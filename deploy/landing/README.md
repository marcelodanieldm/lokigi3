# Landing de Lokigi3

Sitio estático en https://lokigi3.dmglobal.tech (proyecto Docker `lokigi3-landing` del VPS).

- Los archivos están en `site/`: `index.html`, `estilos.css` y `privacidad/index.html`. Las ilustraciones son SVG dentro del HTML, sin imágenes externas.
- Los botones "Probar gratis" y "Auditar mi perfil" apuntan a los formularios de n8n (`/form/lokigi3-alta` y `/form/lokigi3-auditoria`, ver `n8n/simple/`).
- Después de cambiar algo en `site/`, regenerá el compose con `npm run landing:compose` (un test falla si quedó desactualizado) y volvé a desplegar el proyecto `lokigi3-landing` con ese `docker-compose.yml`.
