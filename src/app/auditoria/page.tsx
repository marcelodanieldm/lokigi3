import { createPlacesClient } from "@/server/audit/places";
import { startAudit } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  invalid: "Revisá el email y elegí tu negocio de la lista.",
  rate_limited: "Ya pediste 3 auditorías hoy. Probá de nuevo mañana.",
  places_disabled: "La auditoría todavía no está habilitada. Escribinos a hola@dmglobal.tech.",
  not_found: "No encontramos ese negocio en Google Maps.",
  places_error: "Google Maps no respondió. Probá de nuevo en unos minutos.",
};

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; error?: string }>;
}) {
  const { q = "", error } = await searchParams;
  const query = q.trim().slice(0, 120);
  const places = createPlacesClient();
  const hits = query.length >= 3 && places ? await places.search(query).catch(() => null) : [];

  return (
    <main>
      <h1>Auditoría gratis de tu perfil de Google</h1>
      <p className="muted">
        Te mostramos cómo está tu negocio en Google Maps frente a tu competencia cercana y qué mejorar
        primero. Tarda menos de un minuto.
      </p>

      <form method="get">
        <label htmlFor="q">Nombre del negocio y ciudad</label>
        <input id="q" name="q" defaultValue={query} placeholder="Ej.: Parrilla Don Tito, Rosario" required minLength={3} />
        <button type="submit">Buscar</button>
      </form>

      {error && ERRORS[error] && (
        <p className="error" role="alert">
          {ERRORS[error]}
        </p>
      )}
      {!places && <p className="error">{ERRORS.places_disabled}</p>}
      {hits === null && <p className="error">{ERRORS.places_error}</p>}
      {query.length >= 3 && hits?.length === 0 && places && <p>No encontramos resultados. Probá agregando la ciudad.</p>}

      {hits && hits.length > 0 && (
        <form action={startAudit} className="card">
          <input type="hidden" name="q" value={query} />
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend>
              <strong>Elegí tu negocio</strong>
            </legend>
            {hits.map((h, i) => (
              <label key={h.placeId} style={{ fontWeight: 400, display: "flex", gap: "0.5rem" }}>
                <input type="radio" name="placeId" value={h.placeId} defaultChecked={i === 0} style={{ width: "auto" }} />
                <span>
                  {h.name}
                  {h.address && <span className="muted"> · {h.address}</span>}
                </span>
              </label>
            ))}
          </fieldset>
          <label htmlFor="email">Tu email (te mandamos el resultado)</label>
          <input id="email" name="email" type="email" autoComplete="email" required />
          <button type="submit">Ver mi auditoría</button>
        </form>
      )}
    </main>
  );
}
