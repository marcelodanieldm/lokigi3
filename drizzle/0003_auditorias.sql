CREATE TABLE "audits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"place_id" text NOT NULL,
	"place_name" text NOT NULL,
	"email" text NOT NULL,
	"ip_hash" text,
	"agency_id" uuid,
	"score" integer NOT NULL,
	"result" jsonb NOT NULL,
	"converted_tenant_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audits" ADD CONSTRAINT "audits_converted_tenant_id_tenants_id_fk" FOREIGN KEY ("converted_tenant_id") REFERENCES "public"."tenants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audits_place_id_created_at_index" ON "audits" USING btree ("place_id","created_at");--> statement-breakpoint
CREATE INDEX "audits_email_created_at_index" ON "audits" USING btree ("email","created_at");--> statement-breakpoint
CREATE INDEX "audits_ip_hash_created_at_index" ON "audits" USING btree ("ip_hash","created_at");