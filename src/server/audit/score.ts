import type {
  AuditResult,
  Check,
  CheckId,
  CompetitorRow,
  PlaceSnapshot,
  Recommendation,
} from "./types";

const DAY = 86_400_000;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function avg(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const fmt = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 1 });

export function toCompetitorRow(p: PlaceSnapshot): CompetitorRow {
  return {
    placeId: p.placeId,
    name: p.name,
    rating: p.rating,
    reviewCount: p.reviewCount,
    photoCount: p.photoCount,
    hasWebsite: Boolean(p.website),
    hasHours: p.hasHours,
  };
}

/**
 * Audita un perfil de Google Maps contra sus competidores. Es una función pura
 * (sin red ni base) para poder testearla y reprocesar auditorías viejas.
 */
export function scoreAudit(
  place: PlaceSnapshot,
  competitors: PlaceSnapshot[],
  now: Date = new Date(),
): AuditResult {
  const compRatings = competitors.map((c) => c.rating).filter((r): r is number => r !== null);
  const rawAvg = avg(compRatings);
  const avgRating = rawAvg === null ? null : Math.round(rawAvg * 100) / 100;
  const medianReviews = median(competitors.map((c) => c.reviewCount));
  const checks: Check[] = [];

  // 1. Nota frente a la competencia (25)
  {
    const r = place.rating;
    let score = 0;
    let detail = "Todavía no tiene nota en Google.";
    if (r !== null) {
      const vsComp = avgRating === null ? 0 : r - avgRating;
      score = clamp((r - 3.5) / 1.3) * 0.7 + clamp(0.5 + vsComp) * 0.3;
      detail =
        avgRating === null
          ? `Nota ${fmt(r)}.`
          : `Nota ${fmt(r)} contra ${fmt(avgRating)} de promedio de tu competencia.`;
    }
    checks.push({ id: "rating", label: "Nota promedio", weight: 25, score, detail });
  }

  // 2. Cantidad de reseñas frente a la competencia (20)
  {
    const n = place.reviewCount;
    const ref = medianReviews ?? 50;
    const score = ref <= 0 ? (n > 0 ? 1 : 0) : clamp(n / ref);
    const detail =
      medianReviews === null
        ? `${n} reseñas.`
        : `${n} reseñas contra ${fmt(medianReviews)} de la competencia (mediana).`;
    checks.push({ id: "review_volume", label: "Cantidad de reseñas", weight: 20, score, detail });
  }

  // 3. Actividad reciente: reseñas en los últimos 30 días (15)
  {
    const dates = place.reviews
      .map((r) => (r.publishTime ? Date.parse(r.publishTime) : NaN))
      .filter((d) => !Number.isNaN(d));
    const newest = dates.length ? Math.max(...dates) : null;
    const days = newest === null ? null : Math.floor((now.getTime() - newest) / DAY);
    const score = days === null ? 0 : days <= 30 ? 1 : days <= 90 ? 0.5 : 0;
    const detail =
      days === null
        ? "No hay reseñas visibles con fecha."
        : `La reseña más reciente que muestra Google tiene ${days} días.`;
    checks.push({ id: "recent_activity", label: "Reseñas recientes", weight: 15, score, detail });
  }

  // 4. Reseñas negativas entre las que muestra Google (10)
  {
    const neg = place.reviews.filter((r) => r.rating <= 3).length;
    const total = place.reviews.length;
    const score = total === 0 ? 0.5 : clamp(1 - neg / 2);
    const detail =
      total === 0
        ? "Google no muestra reseñas para analizar."
        : `${neg} de las ${total} reseñas que muestra Google tienen 3 estrellas o menos.`;
    checks.push({ id: "negative_recent", label: "Reseñas negativas visibles", weight: 10, score, detail });
  }

  // 5 a 9. Completitud del perfil (30) y estado (pesa como bloqueo)
  checks.push({
    id: "photos",
    label: "Fotos",
    weight: 10,
    score: clamp(place.photoCount / 10),
    detail: place.photoCount >= 10 ? "Tiene 10 fotos o más." : `Tiene ${place.photoCount} fotos.`,
  });
  checks.push({
    id: "hours",
    label: "Horarios",
    weight: 8,
    score: place.hasHours ? 1 : 0,
    detail: place.hasHours ? "Tiene horarios cargados." : "No tiene horarios cargados.",
  });
  checks.push({
    id: "website",
    label: "Sitio web",
    weight: 6,
    score: place.website ? 1 : 0,
    detail: place.website ? "Tiene sitio web." : "No tiene sitio web.",
  });
  checks.push({
    id: "phone",
    label: "Teléfono",
    weight: 6,
    score: place.phone ? 1 : 0,
    detail: place.phone ? "Tiene teléfono." : "No tiene teléfono.",
  });
  {
    const ok = place.businessStatus === null || place.businessStatus === "OPERATIONAL";
    checks.push({
      id: "status",
      label: "Estado del negocio",
      weight: 0,
      score: ok ? 1 : 0,
      detail: ok ? "Figura abierto." : `Google lo muestra como ${place.businessStatus}.`,
    });
  }

  const raw = checks.reduce((sum, c) => sum + c.weight * c.score, 0);
  const statusOk = checks.find((c) => c.id === "status")!.score === 1;
  const score = Math.round(statusOk ? raw : Math.min(raw, 20));

  return {
    version: 1,
    generatedAt: now.toISOString(),
    place,
    competitors: competitors.map(toCompetitorRow),
    benchmark: { avgRating, medianReviews },
    score,
    checks,
    recommendations: recommend(place, checks, { avgRating, medianReviews }),
  };
}

const ACTIONS: Record<CheckId, Omit<Recommendation, "checkId" | "priority">> = {
  status: {
    title: "Revisá el estado del perfil",
    action:
      "Google muestra el negocio como cerrado. Si sigue abierto, corregilo ya desde tu Perfil de Negocio: es lo primero que ve un cliente.",
  },
  rating: {
    title: "Subí tu nota",
    action:
      "Respondé cada reseña negativa en menos de 24 horas, con nombre y una solución concreta, y pedí reseña a los clientes conformes justo después de atenderlos.",
  },
  review_volume: {
    title: "Conseguí más reseñas",
    action:
      "Poné un QR con el link de reseña en el mostrador, el ticket y las mesas, y mandalo por WhatsApp después de cada venta. Sin regalos a cambio: Google lo prohíbe.",
  },
  recent_activity: {
    title: "Mantené reseñas frescas",
    action:
      "Google y los clientes valoran las reseñas recientes. Proponete un mínimo de 4 por mes pidiéndolas de forma constante, no en tandas.",
  },
  negative_recent: {
    title: "Atendé las reseñas negativas visibles",
    action:
      "Respondé en público con empatía y sin discutir, ofrecé seguir por privado, y arreglá el tema de fondo que se repite.",
  },
  photos: {
    title: "Sumá fotos",
    action:
      "Subí al menos 10 fotos reales y actuales: fachada para que te encuentren, interior, productos y equipo. Renovalas cada mes.",
  },
  hours: {
    title: "Cargá los horarios",
    action:
      "Sin horarios, Google te muestra menos y los clientes no saben si estás abierto. Cargá también los horarios especiales de feriados.",
  },
  website: {
    title: "Agregá un sitio web",
    action:
      "Aunque sea una página simple o tu perfil de Instagram o catálogo de WhatsApp: da confianza y suma clics al perfil.",
  },
  phone: {
    title: "Agregá un teléfono",
    action: "Poné un número que atiendan, idealmente con WhatsApp, para que te contacten desde Maps.",
  },
};

function recommend(
  place: PlaceSnapshot,
  checks: Check[],
  bench: { avgRating: number | null; medianReviews: number | null },
): Recommendation[] {
  const recs: Recommendation[] = [];
  for (const c of checks) {
    if (c.score >= 0.9) continue;
    const lost = c.id === "status" ? 100 : c.weight * (1 - c.score);
    const priority: Recommendation["priority"] = lost >= 10 ? "alta" : lost >= 5 ? "media" : "baja";
    const base = ACTIONS[c.id];
    let action = base.action;
    if (c.id === "review_volume" && bench.medianReviews !== null && place.reviewCount < bench.medianReviews) {
      const gap = Math.ceil(bench.medianReviews - place.reviewCount);
      action = `Te faltan unas ${gap} reseñas para igualar a tu competencia. ${base.action}`;
    }
    recs.push({ checkId: c.id, priority, title: base.title, action });
  }
  const order = { alta: 0, media: 1, baja: 2 };
  return recs.sort((a, b) => order[a.priority] - order[b.priority]);
}
