ALTER TABLE "locations" ADD COLUMN "inbound_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "notify_reviews" text DEFAULT 'todas' NOT NULL;