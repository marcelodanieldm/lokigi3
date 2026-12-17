// Genera deploy/landing/docker-compose.yml a partir de los archivos de deploy/landing/site/.
// La API de Docker de Hostinger no permite build ni montar archivos del repo, así que cada archivo
// viaja dentro del compose en base64 y nginx:alpine lo escribe al arrancar.
// Uso: node scripts/landing-compose.mjs          (regenera el compose)
//      node scripts/landing-compose.mjs --check  (falla si el compose no está al día)
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const sitio = join(raiz, "deploy/landing/site");
const destino = join(raiz, "deploy/landing/docker-compose.yml");

function archivos(dir) {
  return readdirSync(dir)
    .sort()
    .flatMap((n) => (statSync(join(dir, n)).isDirectory() ? archivos(join(dir, n)) : [join(dir, n)]));
}

export function generarCompose() {
  const lineas = archivos(sitio).flatMap((f) => {
    const ruta = relative(sitio, f).split("\\").join("/");
    const b64 = readFileSync(f).toString("base64");
    const carpeta = dirname(ruta);
    return [
      ...(carpeta !== "." ? [`        mkdir -p $$H/${carpeta}`] : []),
      `        echo '${b64}' | base64 -d > $$H/${ruta}`,
    ];
  });
  return `# Landing pública de Lokigi3 en lokigi3.dmglobal.tech (Hostinger VPS, detrás de Traefik).
# NO EDITAR A MANO: se genera con \`node scripts/landing-compose.mjs\` desde deploy/landing/site/.
services:
  landing:
    image: nginx:alpine
    container_name: lokigi3-landing
    restart: unless-stopped
    command:
      - /bin/sh
      - -c
      - |
        set -e
        H=/usr/share/nginx/html
        rm -f $$H/index.html
${lineas.join("\n")}
        nginx -g 'daemon off;'
    labels:
      - traefik.enable=true
      - traefik.docker.network=traefik-proxy
      - traefik.http.routers.lokigi3-landing.rule=Host(\`lokigi3.dmglobal.tech\`)
      - traefik.http.routers.lokigi3-landing.entrypoints=web
      - traefik.http.services.lokigi3-landing.loadbalancer.server.port=80
      - traefik.http.routers.lokigi3-landing-secure.rule=Host(\`lokigi3.dmglobal.tech\`)
      - traefik.http.routers.lokigi3-landing-secure.entrypoints=websecure
      - traefik.http.routers.lokigi3-landing-secure.tls=true
      - traefik.http.routers.lokigi3-landing-secure.tls.certresolver=letsencrypt
    networks:
      - traefik-proxy

networks:
  traefik-proxy:
    external: true
`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const nuevo = generarCompose();
  if (process.argv.includes("--check")) {
    if (readFileSync(destino, "utf8") !== nuevo) {
      console.error("deploy/landing/docker-compose.yml no está al día: corré node scripts/landing-compose.mjs");
      process.exit(1);
    }
    console.log("Compose de la landing al día.");
  } else {
    writeFileSync(destino, nuevo);
    console.log("Generado", relative(raiz, destino));
  }
}
