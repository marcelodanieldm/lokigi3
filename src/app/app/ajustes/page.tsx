import Link from "next/link";
import { getNotificationPrefs } from "@/lib/notifications";
import { requireTenant } from "@/lib/session";
import { disconnectTelegram, saveNotifications, startTelegramLink } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  datos: "Revisá las opciones.",
  telegram_not_linked: "Primero vinculá tu Telegram.",
  whatsapp_not_in_plan: "WhatsApp está incluido en el plan Pro.",
  telegram_off: "Los avisos por Telegram todavía no están activos.",
};

export default async function AjustesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { user, tenant } = await requireTenant();
  const { error, ok } = await searchParams;
  const p = await getNotificationPrefs(tenant.id, user.id);

  return (
    <main>
      <p>
        <Link href="/app">← Volver</Link>
      </p>
      <h1>Avisos</h1>
      <p className="muted">
        Elegí cómo y cuándo te avisamos de las reseñas de {tenant.name}. Cada persona del equipo elige lo suyo.
      </p>
      {ok && <p role="status">Guardado.</p>}
      <form action={saveNotifications} className="card">
        <label htmlFor="channel">Avisarme por</label>
        <select id="channel" name="channel" defaultValue={p.channel}>
          <option value="email">Email ({user.email})</option>
          <option value="telegram" disabled={!p.telegramLinked}>
            Telegram{p.telegramLinked ? "" : " (vinculalo primero)"}
          </option>
          <option value="whatsapp" disabled={!p.whatsappAllowed}>
            WhatsApp{p.whatsappAllowed ? "" : " (plan Pro)"}
          </option>
        </select>

        <label htmlFor="notifyReviews">Qué reseñas</label>
        <select id="notifyReviews" name="notifyReviews" defaultValue={p.notifyReviews}>
          <option value="todas">Todas, con la respuesta sugerida</option>
          <option value="negativas">Solo las de 1 a 3 estrellas</option>
          <option value="ninguna">Ninguna (las veo en el panel)</option>
        </select>
        {error && (
          <p className="error" role="alert">
            {ERRORS[error] ?? ERRORS.datos}
          </p>
        )}
        <button type="submit">Guardar</button>
      </form>

      <div className="card">
        <strong>Telegram</strong>
        {p.telegramLinked ? (
          <>
            <p className="muted">Vinculado. Las reseñas te llegan con botones para copiar la respuesta y abrir Google.</p>
            <form action={disconnectTelegram}>
              <button type="submit" className="secondary">
                Desvincular Telegram
              </button>
            </form>
          </>
        ) : (
          <>
            <p className="muted">
              Gratis y al instante. Tocá el botón, se abre Telegram y apretás &quot;Iniciar&quot;. El enlace vence en 15
              minutos.
            </p>
            <form action={startTelegramLink}>
              <button type="submit">Vincular Telegram</button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
