ALTER TABLE "locations" ADD COLUMN "notify_email" text;--> statement-breakpoint
CREATE INDEX "locations_notify_email_index" ON "locations" USING btree ("notify_email");