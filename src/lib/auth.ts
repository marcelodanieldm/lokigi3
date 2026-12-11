import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { getDb, schema } from "@/db";
import { sendEmail } from "./email";

const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function createAuth() {
  return betterAuth({
    appName: "Lokigi3",
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    // Sin contraseñas (RF-ONB-07): email mágico o "Entrar con Google".
    emailAndPassword: { enabled: false },
    socialProviders: googleEnabled
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          },
        }
      : undefined,
    session: { expiresIn: 60 * 60 * 24 * 30 },
    plugins: [
      magicLink({
        expiresIn: 60 * 15,
        sendMagicLink: async ({ email, url }) => {
          await sendEmail(
            email,
            "Tu link para entrar a Lokigi3",
            `<p>Hola,</p><p>Tocá este botón para entrar a Lokigi3. Vence en 15 minutos.</p><p><a href="${escapeHtml(url)}">Entrar a Lokigi3</a></p><p>Si no lo pediste, ignorá este email.</p>`,
            `Entrá a Lokigi3 con este link (vence en 15 minutos):\n${url}\n\nSi no lo pediste, ignorá este email.`,
          );
        },
      }),
      nextCookies(),
    ],
  });
}

let _auth: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  return (_auth ??= createAuth());
}

export const isGoogleLoginEnabled = googleEnabled;
