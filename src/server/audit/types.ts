/** Foto de un perfil de Google Maps tal como lo devuelve Places API (New). */
export type PlaceSnapshot = {
  placeId: string;
  name: string;
  address: string | null;
  location: { lat: number; lng: number } | null;
  rating: number | null;
  reviewCount: number;
  primaryType: string | null;
  primaryTypeLabel: string | null;
  website: string | null;
  phone: string | null;
  hasHours: boolean;
  /** Places devuelve como máximo 10 fotos: 10 significa "10 o más". */
  photoCount: number;
  businessStatus: string | null;
  mapsUri: string | null;
  /** Hasta 5 reseñas que muestra Google (las "más relevantes"). */
  reviews: { rating: number; text: string | null; publishTime: string | null }[];
};

export type CheckId =
  | "rating"
  | "review_volume"
  | "recent_activity"
  | "negative_recent"
  | "website"
  | "phone"
  | "hours"
  | "photos"
  | "status";

export type Check = {
  id: CheckId;
  label: string;
  /** Peso en el puntaje total (suman 100). */
  weight: number;
  /** 0 a 1: qué parte del peso obtiene. */
  score: number;
  detail: string;
};

export type Recommendation = {
  checkId: CheckId;
  priority: "alta" | "media" | "baja";
  title: string;
  action: string;
};

export type CompetitorRow = {
  placeId: string;
  name: string;
  rating: number | null;
  reviewCount: number;
  photoCount: number;
  hasWebsite: boolean;
  hasHours: boolean;
};

export type AuditResult = {
  version: 1;
  generatedAt: string;
  place: PlaceSnapshot;
  competitors: CompetitorRow[];
  benchmark: { avgRating: number | null; medianReviews: number | null };
  score: number;
  checks: Check[];
  recommendations: Recommendation[];
};

/**
 * Lo único que guardamos de una auditoría. Las políticas de Google Maps Platform solo permiten
 * guardar el identificador del lugar (place_id): nombres, notas, fotos y reseñas de Places no se
 * guardan y se vuelven a pedir al mostrar la auditoría. El puntaje y los pesos son cálculo nuestro.
 */
export type StoredAudit = {
  version: 2;
  generatedAt: string;
  competitorIds: string[];
  score: number;
  checks: { id: CheckId; score: number }[];
};
