-- Para los emails reenviados: encuentra los locales (de cualquier tenant) que
-- reciben los avisos de Google en esa dirección. Devuelve solo ids y nombre.
CREATE OR REPLACE FUNCTION find_locations_by_notify_email(addr text)
RETURNS TABLE (tenant_id uuid, location_id uuid, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.tenant_id, l.id, l.name FROM locations l
  JOIN tenants t ON t.id = l.tenant_id
  WHERE l.notify_email = lower(trim(addr)) AND t.status <> 'baja';
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION find_locations_by_notify_email(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION find_locations_by_notify_email(text) TO lokigi_app;
