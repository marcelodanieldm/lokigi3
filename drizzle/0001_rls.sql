-- Aislamiento de tenants con Row Level Security.
--
-- La app se conecta con el rol lokigi_app (sin BYPASSRLS, no es dueño de las
-- tablas). Cada request abre una transacción y fija el contexto con
--   select set_config('app.tenant_id', '<uuid>', true)   -- db.forTenant()
--   select set_config('app.user_id',   '<id>',   true)   -- db.forUser()
-- Sin contexto, las tablas de clientes devuelven 0 filas.

CREATE OR REPLACE FUNCTION app_tenant() RETURNS uuid
  LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_user() RETURNS text
  LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.user_id', true), '') $$;
--> statement-breakpoint

-- tenants: se ve el tenant activo y los tenants donde el usuario es miembro.
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenants_select ON tenants FOR SELECT USING (
  id = app_tenant()
  OR id IN (SELECT m.tenant_id FROM memberships m WHERE m.user_id = app_user())
);
--> statement-breakpoint
CREATE POLICY tenants_insert ON tenants FOR INSERT WITH CHECK (id = app_tenant());
--> statement-breakpoint
CREATE POLICY tenants_update ON tenants FOR UPDATE USING (id = app_tenant()) WITH CHECK (id = app_tenant());
--> statement-breakpoint
CREATE POLICY tenants_delete ON tenants FOR DELETE USING (id = app_tenant());
--> statement-breakpoint

-- memberships: las del tenant activo, y las propias del usuario (para el selector de tenant).
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY memberships_select ON memberships FOR SELECT USING (
  tenant_id = app_tenant() OR user_id = app_user()
);
--> statement-breakpoint
CREATE POLICY memberships_write ON memberships FOR ALL
  USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant());
--> statement-breakpoint

-- Tablas de datos de clientes: solo el tenant activo.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['locations', 'reviews', 'jobs', 'audit_log'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING (tenant_id = app_tenant()) WITH CHECK (tenant_id = app_tenant())',
      t || '_tenant', t);
  END LOOP;
END $$;
--> statement-breakpoint

-- Cola: el worker toma trabajos de todos los tenants solo a través de esta
-- función (SECURITY DEFINER), nunca con un rol que saltee RLS.
CREATE OR REPLACE FUNCTION claim_jobs(job_types text[], max_jobs int DEFAULT 10)
RETURNS SETOF jobs
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1, updated_at = now()
  WHERE id IN (
    SELECT id FROM jobs
    WHERE status = 'pending' AND run_after <= now() AND type = ANY(job_types)
    ORDER BY run_after
    LIMIT max_jobs
    FOR UPDATE SKIP LOCKED
  )
  RETURNING *;
$$;
--> statement-breakpoint

-- Planes iniciales (precios en USD de referencia; se cobran en moneda local).
INSERT INTO plans (id, name, price_usd, max_locations, max_competitors, ai_replies_per_month, auto_publish, includes_whatsapp, spend_cap_usd) VALUES
  ('gratis',   'Gratis',     0,  1,  1,   10, false, false, 0.50),
  ('esencial', 'Esencial',  15,  1,  1, NULL, true,  false, 4.50),
  ('pro',      'Pro',       35,  1,  5, NULL, true,  true, 10.50),
  ('agencia',  'Agencia',   99, 10,  5, NULL, true,  false, 30.00)
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint

-- Permisos del rol de la app (lo crea docker/postgres/init.sh).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lokigi_app') THEN
    GRANT USAGE ON SCHEMA public TO lokigi_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lokigi_app;
    REVOKE INSERT, UPDATE, DELETE ON plans FROM lokigi_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO lokigi_app;
    GRANT EXECUTE ON FUNCTION app_tenant(), app_user() TO lokigi_app;
    REVOKE EXECUTE ON FUNCTION claim_jobs(text[], int) FROM PUBLIC;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lokigi_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO lokigi_app;
  END IF;
END $$;
