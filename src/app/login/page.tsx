import { redirect } from "next/navigation";
import { isGoogleLoginEnabled } from "@/lib/auth";
import { getCurrentUser } from "@/lib/session";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/app");
  return (
    <main>
      <h1>Entrar a Lokigi3</h1>
      <p className="muted">Sin contraseña y sin tarjeta. Te mandamos un link a tu email.</p>
      <LoginForm google={isGoogleLoginEnabled} />
    </main>
  );
}
