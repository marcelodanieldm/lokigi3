import { describe, expect, it } from "vitest";
import { scoreAudit } from "@/server/audit/score";
import type { PlaceSnapshot } from "@/server/audit/types";

const now = new Date("2026-12-12T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();

function place(over: Partial<PlaceSnapshot> = {}): PlaceSnapshot {
  return {
    placeId: "p1",
    name: "Parrilla Don Tito",
    address: "Av. Siempreviva 123",
    location: { lat: -34.6, lng: -58.4 },
    rating: 4.6,
    reviewCount: 320,
    primaryType: "restaurant",
    primaryTypeLabel: "Restaurante",
    website: "https://dontito.com.ar",
    phone: "011 4444-4444",
    hasHours: true,
    photoCount: 10,
    businessStatus: "OPERATIONAL",
    mapsUri: null,
    reviews: [5, 5, 4, 5, 5].map((rating, i) => ({ rating, text: "ok", publishTime: daysAgo(3 + i) })),
    ...over,
  };
}

const comps = [
  place({ placeId: "c1", name: "A", rating: 4.2, reviewCount: 200 }),
  place({ placeId: "c2", name: "B", rating: 4.4, reviewCount: 300 }),
];

describe("auditoría de perfil", () => {
  it("un perfil completo y mejor que la competencia saca puntaje alto y pocas recomendaciones", () => {
    const r = scoreAudit(place(), comps, now);
    expect(r.score).toBeGreaterThanOrEqual(85);
    expect(r.recommendations.filter((x) => x.priority === "alta")).toHaveLength(0);
    expect(r.benchmark).toEqual({ avgRating: 4.3, medianReviews: 250 });
    expect(r.competitors.map((c) => c.name)).toEqual(["A", "B"]);
  });

  it("un perfil flojo recibe recomendaciones priorizadas y concretas", () => {
    const r = scoreAudit(
      place({
        rating: 3.8,
        reviewCount: 40,
        website: null,
        hasHours: false,
        photoCount: 2,
        reviews: [2, 5, 1, 4, 5].map((rating) => ({ rating, text: "x", publishTime: daysAgo(200) })),
      }),
      comps,
      now,
    );
    expect(r.score).toBeLessThan(50);
    const ids = r.recommendations.map((x) => x.checkId);
    expect(ids).toEqual(expect.arrayContaining(["rating", "review_volume", "recent_activity", "photos", "hours", "website"]));
    expect(r.recommendations[0].priority).toBe("alta");
    const vol = r.recommendations.find((x) => x.checkId === "review_volume")!;
    expect(vol.action).toContain("210 reseñas");
  });

  it("si Google lo muestra cerrado, el puntaje se limita y es la primera recomendación", () => {
    const r = scoreAudit(place({ businessStatus: "CLOSED_TEMPORARILY" }), comps, now);
    expect(r.score).toBeLessThanOrEqual(20);
    expect(r.recommendations[0].checkId).toBe("status");
  });

  it("funciona sin competidores y sin reseñas", () => {
    const r = scoreAudit(place({ rating: null, reviewCount: 0, reviews: [] }), [], now);
    expect(r.benchmark).toEqual({ avgRating: null, medianReviews: null });
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.checks.find((c) => c.id === "rating")!.detail).toContain("Todavía no tiene nota");
  });
});
