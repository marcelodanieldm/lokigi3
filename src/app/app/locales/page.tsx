import Link from "next/link";
import { listLocations } from "@/lib/locations";
import { requireTenant } from "@/lib/session";
import { createLocation } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  datos: "Revisá el nombre del local y el email.",
  plan: "Tu plan no admite más locales. Pasate a Agencia para sumar más.",
  permiso: "Tu usuario solo puede ver, no agregar locales.",
};

export default async function LocalesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { user, tenant } = await requireTenant();
  const { error, ok } = await searchParams;
  const locations = await listLocations(tenant.id);
  const inbox = process.env.INBOUND_EMAIL;

  return (
    <main>
      <p>
        <Link href="/app">← Volver</Link>
      </p>
      <h1>Tus locales</h1>
      {ok && <p role="status">Local agregado. Ahora configurá el reenvío de los avisos de Google.</p>}

      {locations.map((l) => (
        <div className="card" key={l.id}>
          <strong>
            <Link href={`/app/locales/${l.id}`}>{l.name}</Link>
          </strong>
          <div className="muted">
            Avisos de Google en: {l.notifyEmail ?? "sin configurar"}
            {!l.inboundEnabled && " · lectura pausada"}
          </div>
        </div>
      ))}

      {locations.length > 0 && (
        <div className="card">
          <strong>Cómo nos llegan tus reseñas</strong>
          <ol>
            <li>
              En tu Perfil de Negocio de Google, dejá activados los avisos por email de{" "}
              <em>reseñas nuevas</em> (Notificaciones → Clientes → Reseñas).
            </li>
            <li>
              En el email que recibe esos avisos, agregá <strong>{inbox ?? "la casilla de Lokigi3"}</strong> como
              dirección de reenvío. Gmail manda un código para confirmarla: te lo reenviamos a vos por email.
            </li>
            <li>
              Creá un filtro para los mensajes de <em>businessprofile-noreply@google.com</em> que los reenvíe a esa
              dirección.
            </li>
            <li>Listo: cada reseña nueva te llega con una respuesta sugerida para copiar y pegar.</li>
          </ol>
          <p className="muted">
            Solo leemos los avisos de reseñas. Cualquier otro email que llegue por error se descarta.
          </p>
        </div>
      )}

      {tenant.role !== "viewer" && (
        <form action={createLocation} className="card">
          <strong>Agregar un local</strong>
          <label htmlFor="name">Nombre tal como aparece en Google Maps</label>
          <input id="name" name="name" required minLength={2} maxLength={120} />
          <label htmlFor="notifyEmail">Email que recibe los avisos de Google</label>
          <input id="notifyEmail" name="notifyEmail" type="email" required defaultValue={user.email} />
          {error && (
            <p className="error" role="alert">
              {ERRORS[error] ?? ERRORS.datos}
            </p>
          )}
          <button type="submit">Agregar local</button>
        </form>
      )}
    </main>
  );
}
