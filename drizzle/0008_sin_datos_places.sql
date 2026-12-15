ALTER TABLE "audits" DROP COLUMN "place_name";--> statement-breakpoint
-- Auditorías viejas guardaban datos de Places: se borran (no hay producción todavía).
DELETE FROM audits WHERE (result->>'version') IS DISTINCT FROM '2';
