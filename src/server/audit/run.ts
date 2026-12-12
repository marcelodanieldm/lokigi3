import { createHash } from "node:crypto";
import { and, desc, eq, gte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema, type Db } from "@/db";
import { createPlacesClient, PlacesError, type PlacesClient } from "./places";
import { scoreAudit } from "./score";
import type { AuditResult } from "./types";

export const AUDITS_PER_DAY = 3; // RF-ONB-02: por email o IP
export const CACHE_DAYS = 7; // RF-ONB-05: se reutiliza para no gastar cuota de Places
export const COMPETITORS = 5;
export const RADIUS_METERS = 2000;

export type RunAuditInput = { placeId: string; email: string; ip?: string | null; agencyId?: string | null };
export type RunAuditOutcome =
  | { ok: true; id: string; cached: boolean }
  | { ok: false; reason: "invalid" | "rate_limited" | "places_disabled" | "not_found" | "places_error" };

export function hashIp(ip: string) {
  const salt = process.env.BETTER_AUTH_SECRET ?? "lokigi3";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

const Email = z.string().trim().toLowerCase().email().max(200);

export async function runAudit(
  input: RunAuditInput,
  deps: { db?: Db; places?: PlacesClient | null; now?: Date } = {},
): Promise<RunAuditOutcome> {
  const db = deps.db ?? getDb();
  const now = deps.now ?? new Date();
  const email = Email.safeParse(input.email);
  if (!email.success || !input.placeId) return { ok: false, reason: "invalid" };
  const ipHash = input.ip ? hashIp(input.ip) : null;

  const since = new Date(now.getTime() - 86_400_000);
  const who = ipHash
    ? or(eq(schema.audits.email, email.data), eq(schema.audits.ipHash, ipHash))
    : eq(schema.audits.email, email.data);
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.audits)
    .where(and(who, gte(schema.audits.createdAt, since)));
  if (n >= AUDITS_PER_DAY) return { ok: false, reason: "rate_limited" };

  const cacheSince = new Date(now.getTime() - CACHE_DAYS * 86_400_000);
  const [cached] = await db
    .select({ result: schema.audits.result, score: schema.audits.score, placeName: schema.audits.placeName })
    .from(schema.audits)
    .where(and(eq(schema.audits.placeId, input.placeId), gte(schema.audits.createdAt, cacheSince)))
    .orderBy(desc(schema.audits.createdAt))
    .limit(1);

  let result: AuditResult;
  if (cached) {
    result = cached.result as AuditResult;
  } else {
    const places = deps.places === undefined ? createPlacesClient() : deps.places;
    if (!places) return { ok: false, reason: "places_disabled" };
    try {
      const place = await places.details(input.placeId);
      const competitors = await places.nearby(place, COMPETITORS, RADIUS_METERS);
      result = scoreAudit(place, competitors, now);
    } catch (e) {
      if (e instanceof PlacesError && (e.status === 404 || e.status === 400)) return { ok: false, reason: "not_found" };
      console.error("[audit] Places falló", e);
      return { ok: false, reason: "places_error" };
    }
  }

  const [row] = await db
    .insert(schema.audits)
    .values({
      placeId: input.placeId,
      placeName: result.place.name,
      email: email.data,
      ipHash,
      agencyId: input.agencyId ?? null,
      score: result.score,
      result,
      createdAt: now,
    })
    .returning({ id: schema.audits.id });
  return { ok: true, id: row.id, cached: Boolean(cached) };
}

export async function getAudit(id: string, db: Db = getDb()) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db
    .select({ id: schema.audits.id, createdAt: schema.audits.createdAt, result: schema.audits.result })
    .from(schema.audits)
    .where(eq(schema.audits.id, id));
  return row ? { ...row, result: row.result as AuditResult } : null;
}
