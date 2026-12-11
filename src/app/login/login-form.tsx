"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function LoginForm({ google }: { google: boolean }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const { error } = await authClient.signIn.magicLink({ email, callbackURL: "/app" });
    setState(error ? "error" : "sent");
  }

  if (state === "sent") {
    return (
      <div className="card" role="status">
        Listo. Revisá <strong>{email}</strong> y tocá el link para entrar. Vence en 15 minutos.
      </div>
    );
  }

  return (
    <>
      <form onSubmit={onSubmit}>
        <label htmlFor="email">Tu email</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button type="submit" disabled={state === "sending"}>
          {state === "sending" ? "Enviando…" : "Mandame el link"}
        </button>
        {state === "error" && (
          <p className="error" role="alert">
            No pudimos mandar el link. Probá de nuevo en un minuto.
          </p>
        )}
      </form>
      {google && (
        <button
          type="button"
          className="secondary"
          onClick={() => authClient.signIn.social({ provider: "google", callbackURL: "/app" })}
        >
          Entrar con Google
        </button>
      )}
    </>
  );
}
