import type { PlaceSnapshot } from "./types";

/**
 * Cliente mínimo de Places API (New). Pide solo los campos necesarios
 * (field mask) para quedar en los SKU y cupos gratis más bajos posibles.
 * Docs: https://developers.google.com/maps/documentation/places/web-service/op-overview
 */
const BASE = "https://places.googleapis.com/v1";

const DETAIL_FIELDS = [
  "id",
  "displayName",
  "formattedAddress",
  "location",
  "rating",
  "userRatingCount",
  "primaryType",
  "primaryTypeDisplayName",
  "websiteUri",
  "nationalPhoneNumber",
  "regularOpeningHours",
  "photos",
  "businessStatus",
  "googleMapsUri",
  "reviews",
];

export type PlaceSearchHit = { placeId: string; name: string; address: string | null };

export interface PlacesClient {
  search(query: string): Promise<PlaceSearchHit[]>;
  details(placeId: string): Promise<PlaceSnapshot>;
  /** Competidores cercanos del mismo rubro, ordenados por popularidad. */
  nearby(place: PlaceSnapshot, max: number, radiusMeters: number): Promise<PlaceSnapshot[]>;
}

type ApiPlace = {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  primaryType?: string;
  primaryTypeDisplayName?: { text?: string };
  websiteUri?: string;
  nationalPhoneNumber?: string;
  regularOpeningHours?: unknown;
  photos?: unknown[];
  businessStatus?: string;
  googleMapsUri?: string;
  reviews?: { rating?: number; text?: { text?: string }; publishTime?: string }[];
};

export function toSnapshot(p: ApiPlace): PlaceSnapshot {
  return {
    placeId: p.id,
    name: p.displayName?.text ?? "(sin nombre)",
    address: p.formattedAddress ?? null,
    location: p.location ? { lat: p.location.latitude, lng: p.location.longitude } : null,
    rating: p.rating ?? null,
    reviewCount: p.userRatingCount ?? 0,
    primaryType: p.primaryType ?? null,
    primaryTypeLabel: p.primaryTypeDisplayName?.text ?? null,
    website: p.websiteUri ?? null,
    phone: p.nationalPhoneNumber ?? null,
    hasHours: Boolean(p.regularOpeningHours),
    photoCount: p.photos?.length ?? 0,
    businessStatus: p.businessStatus ?? null,
    mapsUri: p.googleMapsUri ?? null,
    reviews: (p.reviews ?? []).map((r) => ({
      rating: r.rating ?? 0,
      text: r.text?.text ?? null,
      publishTime: r.publishTime ?? null,
    })),
  };
}

export class PlacesError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function createPlacesClient(apiKey = process.env.PLACES_API_KEY): PlacesClient | null {
  if (!apiKey) return null;
  const key = apiKey;

  async function call<T>(path: string, init: { method: "GET" | "POST"; fields: string[]; body?: unknown }) {
    const res = await fetch(`${BASE}${path}`, {
      method: init.method,
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": init.fields.join(","),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new PlacesError(`Places ${path}: ${res.status}`, res.status);
    return (await res.json()) as T;
  }

  return {
    async search(query) {
      const data = await call<{ places?: ApiPlace[] }>("/places:searchText", {
        method: "POST",
        fields: ["places.id", "places.displayName", "places.formattedAddress"],
        body: { textQuery: query, languageCode: "es", regionCode: "AR", pageSize: 5 },
      });
      return (data.places ?? []).map((p) => ({
        placeId: p.id,
        name: p.displayName?.text ?? "(sin nombre)",
        address: p.formattedAddress ?? null,
      }));
    },

    async details(placeId) {
      if (!/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) throw new PlacesError("place_id inválido", 400);
      const p = await call<ApiPlace>(`/places/${placeId}?languageCode=es`, {
        method: "GET",
        fields: DETAIL_FIELDS,
      });
      return toSnapshot(p);
    },

    async nearby(place, max, radiusMeters) {
      if (!place.location || !place.primaryType) return [];
      const data = await call<{ places?: ApiPlace[] }>("/places:searchNearby", {
        method: "POST",
        fields: DETAIL_FIELDS.map((f) => `places.${f}`),
        body: {
          includedPrimaryTypes: [place.primaryType],
          maxResultCount: Math.min(max + 1, 20),
          rankPreference: "POPULARITY",
          languageCode: "es",
          locationRestriction: {
            circle: {
              center: { latitude: place.location.lat, longitude: place.location.lng },
              radius: radiusMeters,
            },
          },
        },
      });
      return (data.places ?? [])
        .filter((p) => p.id !== place.placeId)
        .slice(0, max)
        .map(toSnapshot);
    },
  };
}
