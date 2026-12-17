// Genera los compose de la landing a partir de deploy/landing/site/.
// La API de Docker de Hostinger no permite build, no puede bajar archivos del repo (es privado) y acepta
// compose de hasta 8.192 caracteres. Por eso el sitio viaja comprimido (tar.gz en base64) y partido
// en proyectos chicos "lokigi3-landing-pN" que escriben cada parte en el volumen lokigi3-landing-sitio;
// después "lokigi3-landing" junta las partes, las descomprime y las sirve con nginx.
// Uso: node scripts/landing-compose.mjs          (regenera deploy/landing/*.yml)
//      node scripts/landing-compose.mjs --check  (falla si no están al día)
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const sitio = join(raiz, "deploy/landing/site");
const salida = join(raiz, "deploy/landing");
export const LIMITE_HOSTINGER = 8192;
const TROZO = 7000;

function empaquetar() {
  const tar = execFileSync(
    "tar",
    ["--sort=name", "--mtime=@0", "--owner=0", "--group=0", "--numeric-owner", "-cf", "-", "."],
    { cwd: sitio },
  );
  return execFileSync("gzip", ["-9n"], { input: tar }).toString("base64");
}

const volumen = `volumes:
  sitio:
    name: lokigi3-landing-sitio
`;

/** @returns {Record<string, string>} nombre de archivo → contenido */
export function generarCompose() {
  const b64 = empaquetar();
  const partes = [];
  for (let i = 0; i < b64.length; i += TROZO) partes.push(b64.slice(i, i + TROZO));
  const archivos = {};
  partes.forEach((p, i) => {
    const n = String(i + 1).padStart(2, "0");
    // El sha256 evita publicar una parte que se haya copiado mal: el contenedor sale con error.
    const sha = createHash("sha256").update(`${p}\n`).digest("hex");
    archivos[`parte-${n}.yml`] = `# Proyecto Docker "lokigi3-landing-p${n}". NO EDITAR: npm run landing:compose
services:
  parte:
    image: alpine:3.21
    restart: "no"
    command: ["/bin/sh", "-c", "echo '${p}' > /w/p${n}.tmp && echo '${sha}  /w/p${n}.tmp' | sha256sum -c && mv /w/p${n}.tmp /w/parte-${n}.b64"]
    volumes:
      - sitio:/w
${volumen}`;
  });
  archivos["docker-compose.yml"] = `# Proyecto Docker "lokigi3-landing": landing pública en lokigi3.dmglobal.tech (detrás de Traefik).
# NO EDITAR: se genera con \`npm run landing:compose\` desde deploy/landing/site/. Ver README.md.
services:
  landing:
    image: nginx:alpine
    container_name: lokigi3-landing
    restart: unless-stopped
    environment:
      PARTES: "${partes.length}"
    command:
      - /bin/sh
      - -c
      - |
        set -e
        n=$$(ls /w/parte-*.b64 | wc -l)
        [ "$$n" = "$$PARTES" ] || { echo "faltan partes: hay $$n de $$PARTES"; exit 1; }
        cat /w/parte-*.b64 | tr -d '\\n' | base64 -d | tar xz -C /usr/share/nginx/html
        nginx -g 'daemon off;'
    volumes:
      - sitio:/w:ro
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
${volumen}`;
  return archivos;
}

function actuales() {
  return Object.fromEntries(
    readdirSync(salida)
      .filter((n) => n.endsWith(".yml"))
      .sort()
      .map((n) => [n, readFileSync(join(salida, n), "utf8")]),
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const nuevos = Object.fromEntries(Object.entries(generarCompose()).sort());
  if (process.argv.includes("--check")) {
    if (JSON.stringify(actuales()) !== JSON.stringify(nuevos)) {
      console.error("Los compose de deploy/landing no están al día: corré npm run landing:compose");
      process.exit(1);
    }
    console.log("Compose de la landing al día.");
  } else {
    for (const n of Object.keys(actuales())) if (/^parte-\d+\.yml$/.test(n) && !(n in nuevos)) unlinkSync(join(salida, n));
    for (const [n, c] of Object.entries(nuevos)) writeFileSync(join(salida, n), c);
    console.log("Generados:", Object.keys(nuevos).join(", "));
  }
}
