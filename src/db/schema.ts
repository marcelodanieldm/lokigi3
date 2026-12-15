import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  char,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/*
 * Convención: las columnas se escriben en camelCase acá y quedan en snake_case
 * en la base (casing: "snake_case" en drizzle.config.ts y en el cliente).
 *
 * Toda tabla con datos de un cliente lleva tenantId y tiene RLS (ver
 * drizzle/0001_rls.sql). Las tablas de Better Auth y `plans` son globales.
 */

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/* ---------- Better Auth (globales, sin RLS) ---------- */

export const user = pgTable("user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  // Canal de chat por usuario (ajuste 3 del doc de requisitos)
  telegramChatId: text(),
  whatsappPhone: text(),
  preferredChannel: text().notNull().default("email"), // telegram | whatsapp | email
  isPlatformAdmin: boolean().notNull().default(false),
  ...timestamps,
});

export const session = pgTable("session", {
  id: text().primaryKey(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  token: text().notNull().unique(),
  ipAddress: text(),
  userAgent: text(),
  userId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  ...timestamps,
});

export const account = pgTable("account", {
  id: text().primaryKey(),
  accountId: text().notNull(),
  providerId: text().notNull(),
  userId: text()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: timestamp({ withTimezone: true }),
  refreshTokenExpiresAt: timestamp({ withTimezone: true }),
  scope: text(),
  password: text(),
  ...timestamps,
});

export const verification = pgTable("verification", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  ...timestamps,
});

/* ---------- Planes (global, solo lectura para la app) ---------- */

export const plans = pgTable("plans", {
  id: text().primaryKey(), // gratis | esencial | pro | agencia
  name: text().notNull(),
  priceUsd: numeric({ precision: 10, scale: 2 }).notNull(),
  maxLocations: integer().notNull(),
  maxCompetitors: integer().notNull(),
  aiRepliesPerMonth: integer(), // null = sin límite
  autoPublish: boolean().notNull(),
  includesWhatsapp: boolean().notNull().default(false),
  spendCapUsd: numeric({ precision: 10, scale: 2 }).notNull(),
});

/* ---------- Tenants y permisos ---------- */

export const tenantStatus = pgEnum("tenant_status", ["trial", "activo", "moroso", "baja"]);
export const memberRole = pgEnum("member_role", ["owner", "admin", "viewer", "agency_admin"]);

export const tenants = pgTable("tenants", {
  id: uuid().primaryKey().defaultRandom(),
  agencyId: uuid(), // Fase 4: marca blanca. Null = cliente directo
  name: text().notNull(),
  country: char({ length: 2 }).notNull(),
  currency: char({ length: 3 }).notNull(),
  planId: text()
    .notNull()
    .references(() => plans.id),
  status: tenantStatus().notNull().default("trial"),
  trialUntil: timestamp({ withTimezone: true }),
  onboardingStep: integer().notNull().default(1),
  ...timestamps,
});

export const memberships = pgTable(
  "memberships",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid()
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: memberRole().notNull(),
    /** Qué reseñas le avisamos a esta persona en este negocio: todas | negativas (1 a 3 estrellas) | ninguna. */
    notifyReviews: text().notNull().default("todas"),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex().on(t.tenantId, t.userId), index().on(t.userId)],
);

/* ---------- Locales y reseñas ---------- */

export const locations = pgTable(
  "locations",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid()
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    gbpLocationName: text(), // accounts/x/locations/y
    placeId: text(),
    name: text().notNull(),
    address: text(),
    category: text(),
    brandTone: text(),
    /** Email que recibe los avisos de Google de este local (lo reenvía a Lokigi3). */
    notifyEmail: text(),
    /** El cliente puede pausar la lectura de reseñas de un local sin borrarlo. */
    inboundEnabled: boolean().notNull().default(true),
    autoReplyRules: jsonb().notNull().default(sql`'{"autoPublishMinStars":4,"delayMinutes":30}'::jsonb`),
    ...timestamps,
  },
  (t) => [index().on(t.tenantId), index().on(t.notifyEmail)],
);

export const reviewStatus = pgEnum("review_status", [
  "nueva",
  "sugerida",
  "aprobada",
  "publicada",
  "ignorada",
]);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid()
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    locationId: uuid()
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
    source: text().notNull().default("google"),
    externalId: text().notNull(),
    author: text(),
    stars: integer().notNull(),
    body: text(),
    language: text(),
    reviewedAt: timestamp({ withTimezone: true }).notNull(),
    replyText: text(),
    repliedAt: timestamp({ withTimezone: true }),
    status: reviewStatus().notNull().default("nueva"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex().on(t.source, t.externalId),
    index().on(t.tenantId, t.locationId, t.reviewedAt),
  ],
);

/* ---------- Cola de trabajos (reemplaza a Redis) ---------- */

export const jobStatus = pgEnum("job_status", ["pending", "running", "done", "failed"]);

export const jobs = pgTable(
  "jobs",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    tenantId: uuid().references(() => tenants.id, { onDelete: "cascade" }),
    type: text().notNull(),
    payload: jsonb().notNull().default(sql`'{}'::jsonb`),
    status: jobStatus().notNull().default("pending"),
    attempts: integer().notNull().default(0),
    maxAttempts: integer().notNull().default(3),
    runAfter: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lockedAt: timestamp({ withTimezone: true }),
    lastError: text(),
    ...timestamps,
  },
  (t) => [index().on(t.status, t.runAfter)],
);

/* ---------- Auditoría de acciones ---------- */

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    tenantId: uuid()
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: text(),
    action: text().notNull(),
    detail: jsonb().notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.tenantId, t.createdAt)],
);

/* ---------- Auditorías de perfiles de Google Maps ---------- */

/*
 * Sin RLS a propósito: la auditoría existe antes que el tenant (prospectos).
 * Se lee solo por id (uuid aleatorio) y nunca se lista desde la app.
 */
export const audits = pgTable(
  "audits",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Único dato de Places que se guarda (política de Google Maps Platform). */
    placeId: text().notNull(),
    email: text().notNull(),
    ipHash: text(),
    agencyId: uuid(),
    score: integer().notNull(),
    result: jsonb().notNull(),
    convertedTenantId: uuid().references(() => tenants.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.placeId, t.createdAt), index().on(t.email, t.createdAt), index().on(t.ipHash, t.createdAt)],
);
