import Link from "next/link";
import { notFound } from "next/navigation";
import { getAudit } from "@/server/audit/run";

export const dynamic = "force-dynamic";

const PRIORITY = { alta: "Prioridad alta", media: "Prioridad media", baja: "Prioridad baja" };
const num = (n: number | null, d = 1) =>
  n === null ? "—" : n.toLocaleString("es-AR", { maximumFractionDigits: d, minimumFractionDigits: 0 });

export default async function AuditResultPage({ params }: { params: Promise<{ id: string }> }) {
  const audit = await getAudit((await params).id);
  if (!audit) notFound();
  if (!audit.live) {
    return (
      <main>
        <p className="muted">Auditoría del {audit.createdAt.toLocaleDateString("es-AR")}</p>
        <h1>Tu puntaje: {audit.score} / 100</h1>
        <p>No pudimos traer el detalle de Google en este momento. Probá recargar en unos minutos.</p>
      </main>
    );
  }
  const { place, competitors, benchmark, score, checks, recommendations } = audit.result;
  const verdict = score >= 80 ? "Muy bien" : score >= 60 ? "Bien, con margen" : score >= 40 ? "Flojo" : "Necesita atención";

  return (
    <main>
      <p className="muted">Auditoría del {audit.createdAt.toLocaleDateString("es-AR")}</p>
      <h1>{place.name}</h1>
      {place.address && <p className="muted">{place.address}</p>}

      <div className="card">
        <p style={{ fontSize: "2.4rem", fontWeight: 700, margin: 0 }}>
          {score}
          <span style={{ fontSize: "1rem", fontWeight: 400 }}> / 100</span>
        </p>
        <p style={{ margin: 0 }}>{verdict}</p>
      </div>

      <h2>Qué mejorar primero</h2>
      {recommendations.length === 0 ? (
        <p>Tu perfil está muy bien. Mantené el ritmo de reseñas y respuestas.</p>
      ) : (
        <ol>
          {recommendations.map((r) => (
            <li key={r.checkId} style={{ marginBottom: "0.8rem" }}>
              <strong>{r.title}</strong> <span className="muted">({PRIORITY[r.priority]})</span>
              <br />
              {r.action}
            </li>
          ))}
        </ol>
      )}

      <h2>Vos frente a tu competencia</h2>
      <p className="muted">
        Negocios del mismo rubro a menos de 2 km, ordenados por popularidad en Google.
      </p>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: "0.95rem" }}>
          <thead>
            <tr>
              <th style={th}>Negocio</th>
              <th style={th}>Nota</th>
              <th style={th}>Reseñas</th>
              <th style={th}>Fotos</th>
              <th style={th}>Web</th>
              <th style={th}>Horarios</th>
            </tr>
          </thead>
          <tbody>
            {[
              { ...place, hasWebsite: Boolean(place.website), me: true },
              ...competitors.map((c) => ({ ...c, me: false })),
            ].map((r) => (
              <tr key={r.placeId} style={r.me ? { fontWeight: 700 } : undefined}>
                <td style={td}>{r.me ? `${r.name} (vos)` : r.name}</td>
                <td style={td}>{num(r.rating)}</td>
                <td style={td}>{num(r.reviewCount, 0)}</td>
                <td style={td}>{r.photoCount >= 10 ? "10+" : r.photoCount}</td>
                <td style={td}>{r.hasWebsite ? "Sí" : "No"}</td>
                <td style={td}>{r.hasHours ? "Sí" : "No"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {benchmark.avgRating !== null && (
        <p className="muted">
          Promedio de la competencia: nota {num(benchmark.avgRating)} y {num(benchmark.medianReviews, 0)} reseñas
          (mediana).
        </p>
      )}

      <h2>Detalle</h2>
      <ul>
        {checks
          .filter((c) => c.weight > 0 || c.score < 1)
          .map((c) => (
            <li key={c.id}>
              <strong>{c.label}:</strong> {c.detail}
            </li>
          ))}
      </ul>

      <div className="card">
        <p style={{ marginTop: 0 }}>
          Lokigi3 te ayuda a mejorar todo esto en piloto automático: responde tus reseñas, te avisa de las
          negativas y te manda cada mes qué hacer.
        </p>
        <Link className="button" href="/login">
          Probar 14 días gratis
        </Link>
      </div>
    </main>
  );
}

const th: React.CSSProperties = { textAlign: "left", borderBottom: "1px solid var(--border)", padding: "0.4rem" };
const td: React.CSSProperties = { borderBottom: "1px solid var(--border)", padding: "0.4rem" };
