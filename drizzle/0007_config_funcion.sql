-- Valores válidos de las preferencias y la búsqueda de locales solo con la lectura activa.
ALTER TABLE memberships ADD CONSTRAINT memberships_notify_reviews_check
  CHECK (notify_reviews IN ('todas', 'negativas', 'ninguna'));
--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT user_preferred_channel_check
  CHECK (preferred_channel IN ('email', 'telegram', 'whatsapp'));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION find_locations_by_notify_email(addr text)
RETURNS TABLE (tenant_id uuid, location_id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.tenant_id, l.id, l.name FROM locations l
  JOIN tenants t ON t.id = l.tenant_id
  WHERE l.notify_email = lower(trim(addr)) AND l.inbound_enabled AND t.status <> 'baja';
$$;
