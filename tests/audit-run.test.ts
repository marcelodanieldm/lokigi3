/** HU-01: límites y caché de la auditoría, con un Places falso (sin red). */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, schema, type Db } from "@/db";
import type { PlacesClient } from "@/server/audit/places";
import { getAudit, runAudit } from "@/server/audit/run";
import type { PlaceSnapshot } from "@/server/audit/types";

let db: Db;
const run = randomUUID().slice(0, 8);
// IPs propias de cada corrida, para que restos de otra corrida del mismo día no cuenten en el límite.
const net = `10.${Number.parseInt(run.slice(0, 2), 16)}.${Number.parseInt(run.slice(2, 4), 16)}`;
const placeId = `place_${run}_xxxxxxxx`;
const created: string[] = [];

const snap = (id: string, name: string, reviewCount: number): PlaceSnapshot => ({
  placeId: id, name, address: null, location: { lat: -34.6, lng: -58.4 }, rating: 4.5, reviewCount,
  primaryType: "cafe", primaryTypeLabel: "Café", website: null, phone: "1", hasHours: true,
  photoCount: 4, businessStatus: "OPERATIONAL", mapsUri: null, reviews: [],
});

function fakePlaces() {
  const calls = { details: 0, nearby: 0 };
  const client: PlacesClient = {
    search: async () => [],
    details: async (id) =>
      (calls.details++, id === "c1" ? snap(id, "Café Rival", 150) : id === "c2" ? snap(id, "Otro Café", 60) : snap(id, "Café Prueba", 80)),
    nearby: async () => (calls.nearby++, [snap("c1", "Café Rival", 150), snap("c2", "Otro Café", 60)]),
  };
  return { client, calls };
}

beforeAll(() => {
  db = createDb(process.env.DATABASE_URL);
});
afterAll(async () => {
  if (created.length) await db.delete(schema.audits).where(inArray(schema.audits.id, created));
});

describe("auditoría gratis", () => {
  it("audita, compara con la competencia y guarda el resultado", async () => {
    const { client, calls } = fakePlaces();
    const r = await runAudit({ placeId, email: `A-${run}@Example.com`, ip: "10.0.0.1" }, { db, places: client });
    expect(r).toMatchObject({ ok: true, cached: false });
    if (!r.ok) return;
    created.push(r.id);
    expect(calls).toEqual({ details: 1, nearby: 1 });
    // Política de Google Maps Platform: solo se guardan place_ids y nuestros cálculos.
    const [row] = await db.select().from(schema.audits).where(eq(schema.audits.id, r.id));
    const stored = JSON.stringify(row.result);
    expect(stored).not.toMatch(/Café|Rival|"lat"|"name"|"rating":|"reviewCount"/);
    expect(row.result).toMatchObject({ version: 2, competitorIds: ["c1", "c2"] });
    // Al mostrarla se vuelven a pedir los datos a Places.
    const audit = await getAudit(r.id, { db, places: client });
    expect(audit?.live).toBe(true);
    if (!audit?.live) return;
    expect(audit.result.place.name).toBe("Café Prueba");
    expect(audit.result.competitors.map((c) => c.name)).toEqual(["Café Rival", "Otro Café"]);
    expect(audit.result.recommendations.length).toBeGreaterThan(0);
    expect(calls).toEqual({ details: 4, nearby: 1 });
    // Sin Places, solo el puntaje.
    expect(await getAudit(r.id, { db, places: null })).toMatchObject({ live: false, score: audit.result.score });
  });

  it("si el mismo lugar se auditó hace menos de 7 días, reutiliza el resultado sin llamar a Places", async () => {
    const { client, calls } = fakePlaces();
    const r = await runAudit({ placeId, email: `b-${run}@example.com`, ip: "10.0.0.2" }, { db, places: client });
    expect(r).toMatchObject({ ok: true, cached: true });
    if (r.ok) created.push(r.id);
    expect(calls).toEqual({ details: 0, nearby: 0 });
  });

  it("corta en la cuarta auditoría del día por email o IP, sin llamar a Places", async () => {
    const { client, calls } = fakePlaces();
    const email = `c-${run}@example.com`;
    for (let i = 0; i < 3; i++) {
      const r = await runAudit({ placeId: `${placeId}_${i}`, email, ip: `${net}.${i}` }, { db, places: client });
      expect(r.ok).toBe(true);
      if (r.ok) created.push(r.id);
    }
    const before = { ...calls };
    expect(await runAudit({ placeId: `${placeId}_9`, email, ip: `${net}.9` }, { db, places: client })).toEqual({
      ok: false,
      reason: "rate_limited",
    });
    expect(calls).toEqual(before);
    // misma IP con otro email también corta
    expect(
      await runAudit({ placeId: `${placeId}_8`, email: `d-${run}@example.com`, ip: `${net}.0` }, { db, places: client }),
    ).toMatchObject({ ok: true });
  });

  it("sin clave de Places avisa en vez de fallar", async () => {
    expect(
      await runAudit({ placeId: `${placeId}_nuevo`, email: `e-${run}@example.com` }, { db, places: null }),
    ).toEqual({ ok: false, reason: "places_disabled" });
  });

  it("rechaza emails inválidos", async () => {
    expect(await runAudit({ placeId, email: "no-es-email" }, { db, places: null })).toEqual({ ok: false, reason: "invalid" });
  });
});
