-- Cola de trabajos para n8n (HU-21). La app expone claim/finish en la API
-- interna; estas funciones son la única forma de tocar jobs de varios tenants.

GRANT EXECUTE ON FUNCTION claim_jobs(text[], int) TO lokigi_app;
--> statement-breakpoint

-- Resultado de un trabajo:
--   done          → terminado
--   error         → reintento con espera exponencial (1, 2, 4… min); al agotar intentos queda failed
--   rate_limited  → cuota de Google (429): se reprograma y NO cuenta como intento
CREATE OR REPLACE FUNCTION finish_job(job_id bigint, outcome text, error_text text DEFAULT NULL)
RETURNS jobs
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE j jobs;
BEGIN
  IF outcome NOT IN ('done', 'error', 'rate_limited') THEN
    RAISE EXCEPTION 'outcome inválido: %', outcome;
  END IF;
  UPDATE jobs SET
    status = CASE
      WHEN outcome = 'done' THEN 'done'::job_status
      WHEN outcome = 'error' AND attempts >= max_attempts THEN 'failed'::job_status
      ELSE 'pending'::job_status END,
    attempts = CASE WHEN outcome = 'rate_limited' THEN greatest(attempts - 1, 0) ELSE attempts END,
    run_after = CASE
      WHEN outcome = 'error' THEN now() + make_interval(mins => power(2, greatest(attempts - 1, 0))::int)
      WHEN outcome = 'rate_limited' THEN now() + make_interval(mins => 5)
      ELSE run_after END,
    last_error = CASE WHEN outcome = 'done' THEN NULL ELSE left(error_text, 2000) END,
    locked_at = NULL,
    updated_at = now()
  WHERE id = job_id AND status = 'running'
  RETURNING * INTO j;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'job % no existe o no está en curso', job_id;
  END IF;
  RETURN j;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION finish_job(bigint, text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION finish_job(bigint, text, text) TO lokigi_app;
--> statement-breakpoint

-- Trabajos que quedaron "running" más de 15 minutos (n8n se cayó a mitad) vuelven a la cola.
CREATE OR REPLACE FUNCTION requeue_stuck_jobs(stuck_minutes int DEFAULT 15)
RETURNS int
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH r AS (
    UPDATE jobs SET status = 'pending', locked_at = NULL, updated_at = now(),
      last_error = coalesce(last_error, 'trabajo trabado, reencolado')
    WHERE status = 'running' AND locked_at < now() - make_interval(mins => stuck_minutes)
    RETURNING 1
  ) SELECT count(*)::int FROM r;
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION requeue_stuck_jobs(int) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION requeue_stuck_jobs(int) TO lokigi_app;
