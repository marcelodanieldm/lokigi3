import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocation, TONE_PRESETS } from "@/lib/locations";
import { requireTenant } from "@/lib/session";
import { saveLocation } from "./actions";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function LocalPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string }>;
}) {
  const { id } = await params;
  const { error, ok } = await searchParams;
  if (!UUID.test(id)) notFound();
  const { tenant } = await requireTenant();
  const loc = await getLocation(tenant.id, id);
  if (!loc) notFound();
  const readOnly = tenant.role === "viewer";

  return (
    <main>
      <p>
        <Link href="/app/locales">← Locales</Link>
      </p>
      <h1>{loc.name}</h1>
      {ok && <p role="status">Guardado.</p>}
      <form action={saveLocation.bind(null, loc.id)} className="card">
        <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
          <label htmlFor="name">Nombre tal como aparece en Google Maps</label>
          <input id="name" name="name" required minLength={2} maxLength={120} defaultValue={loc.name} />

          <label htmlFor="notifyEmail">Email que recibe los avisos de Google</label>
          <input id="notifyEmail" name="notifyEmail" type="email" required defaultValue={loc.notifyEmail ?? ""} />

          <label style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            <input type="checkbox" name="inboundEnabled" defaultChecked={loc.inboundEnabled} style={{ width: "auto" }} />
            Leer las reseñas nuevas de este local
          </label>
          <p className="muted">Si lo pausás, ignoramos los avisos de este local hasta que lo vuelvas a activar.</p>

          <label htmlFor="brandTone">Cómo querés que suenen las respuestas</label>
          <textarea
            id="brandTone"
            name="brandTone"
            maxLength={500}
            rows={4}
            defaultValue={loc.brandTone ?? TONE_PRESETS.cercano}
            style={{ width: "100%", font: "inherit", padding: "0.7rem", borderRadius: 8, border: "1px solid var(--border)" }}
          />
          <p className="muted">
            Ejemplos: &quot;{TONE_PRESETS.formal}&quot; · &quot;Firmá como Tito&quot; · &quot;Si la reseña es mala,
            ofrecé escribir a hola@tulocal.com&quot;.
          </p>
          {error && (
            <p className="error" role="alert">
              {error === "permiso" ? "Tu usuario solo puede ver." : "Revisá los datos."}
            </p>
          )}
          {!readOnly && <button type="submit">Guardar</button>}
        </fieldset>
      </form>
    </main>
  );
}
