/**
 * Servidor SMTP de entrada de Lokigi3 (sin costo, en el VPS).
 * Los dueños reenvían los avisos de Google a INBOUND_EMAIL; este proceso los recibe y los
 * pasa a la app (POST /api/internal/inbound-email). Solo acepta ese destinatario, mensajes
 * chicos y sin autenticación (es un MX, no un relay: nunca envía nada).
 */
import { readFileSync } from "node:fs";
import { SMTPServer } from "smtp-server";
import { simpleParser } from "mailparser";

const INBOX = (process.env.INBOUND_EMAIL ?? "").trim().toLowerCase();
const APP_URL = process.env.APP_INTERNAL_URL ?? "http://app:3000";
const TOKEN = process.env.INTERNAL_API_TOKEN ?? "";
const PORT = Number(process.env.SMTP_IN_PORT ?? 2525);
const MAX_BYTES = 2 * 1024 * 1024;

if (!INBOX.includes("@") || TOKEN.length < 32) {
  console.error("[smtp-in] faltan INBOUND_EMAIL o INTERNAL_API_TOKEN");
  process.exit(1);
}

/** Error SMTP con código: 4xx = el remitente reintenta, 5xx = rechazo definitivo. */
const smtpError = (code, msg) => Object.assign(new Error(msg), { responseCode: code });

const addrs = (a) => (a ? (Array.isArray(a) ? a : [a]).flatMap((x) => x.value.map((v) => v.address ?? "")) : []);

export async function toPayload(raw) {
  const m = await simpleParser(raw);
  return {
    messageId: (m.messageId ?? `${Date.now()}-${Math.random()}`).slice(0, 500),
    from: (m.from?.text ?? "").slice(0, 500),
    to: [...addrs(m.to), ...addrs(m.cc)].filter(Boolean).slice(0, 20),
    subject: (m.subject ?? "").slice(0, 1000),
    date: m.date?.toISOString(),
    text: (m.text || (typeof m.html === "string" ? m.html.replace(/<[^>]+>/g, " ") : "")).slice(0, 50_000),
  };
}

// STARTTLS solo con un certificado real (SMTP_TLS_KEY / SMTP_TLS_CERT); el de ejemplo de la librería no protege nada.
const tls =
  process.env.SMTP_TLS_KEY && process.env.SMTP_TLS_CERT
    ? { key: readFileSync(process.env.SMTP_TLS_KEY), cert: readFileSync(process.env.SMTP_TLS_CERT) }
    : { hideSTARTTLS: true };

const server = new SMTPServer({
  ...tls,
  name: INBOX.split("@")[1],
  banner: "Lokigi3",
  authOptional: true,
  disabledCommands: ["AUTH"],
  size: MAX_BYTES,
  maxClients: 20,
  socketTimeout: 60_000,
  onRcptTo(address, _session, cb) {
    if (address.address.trim().toLowerCase() !== INBOX) return cb(smtpError(550, "Destinatario desconocido"));
    cb();
  },
  async onData(stream, _session, cb) {
    try {
      const chunks = [];
      let size = 0;
      for await (const c of stream) {
        size += c.length;
        if (size <= MAX_BYTES) chunks.push(c);
      }
      if (stream.sizeExceeded) return cb(smtpError(552, "Mensaje demasiado grande"));
      const payload = await toPayload(Buffer.concat(chunks));
      const res = await fetch(`${APP_URL}/api/internal/inbound-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(60_000),
      });
      const out = await res.json().catch(() => ({}));
      console.info(`[smtp-in] ${res.status} ${out.status ?? ""} ${out.reason ?? ""}`);
      if (res.status >= 500) return cb(smtpError(451, "Probá más tarde"));
      if (!res.ok) return cb(smtpError(554, "Mensaje rechazado"));
      cb();
    } catch (e) {
      console.error("[smtp-in]", e);
      cb(smtpError(451, "Probá más tarde"));
    }
  },
});

server.on("error", (e) => console.error("[smtp-in]", e.message));
if (process.argv[1]?.endsWith("server.mjs")) {
  server.listen(PORT, () => console.info(`[smtp-in] escuchando en ${PORT} para ${INBOX}`));
}
