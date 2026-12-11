import nodemailer from "nodemailer";

/**
 * Email por SMTP (Brevo o Resend en plan gratis). Sin SMTP_HOST, en desarrollo
 * el mensaje se imprime en la consola para no depender de un proveedor.
 */
export async function sendEmail(to: string, subject: string, html: string, text: string) {
  if (!process.env.SMTP_HOST) {
    if (process.env.NODE_ENV === "production") throw new Error("Falta SMTP_HOST");
    console.info(`[email] para=${to} asunto="${subject}"\n${text}`);
    return;
  }
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  await transport.sendMail({
    from: process.env.EMAIL_FROM ?? "Lokigi3 <hola@lokigi3.com>",
    to,
    subject,
    html,
    text,
  });
}
