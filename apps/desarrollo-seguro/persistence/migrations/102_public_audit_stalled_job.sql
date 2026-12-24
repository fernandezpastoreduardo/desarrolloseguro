-- W5: un trabajo V2 que lleva más de cinco minutos sin avanzar de fase no se reintenta cuando caduca su lease
-- (especificación agentic-guidelines/desarrollo-seguro/public-audit-v2-stalled-job.md). Solo cambia la recuperación: un
-- trabajo con lease vigente nunca se toca. Repetible.
ALTER TABLE public.ds_public_audit_jobs ADD COLUMN IF NOT EXISTS furthest_stage smallint;
ALTER TABLE public.ds_public_audit_jobs ADD COLUMN IF NOT EXISTS stage_advanced_at timestamptz;

-- «Avanzar» es alcanzar una fase posterior a todas las anteriores, también entre intentos: un reintento que repite fases
-- no reinicia el plazo. El orden es el canónico de `PUBLIC_AUDIT_V2_PROGRESS_STAGES` de core.
CREATE OR REPLACE FUNCTION public.ds_track_public_audit_stage_advance() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE reached integer;
BEGIN
  reached := array_position(
    ARRAY['target_resolution','navigation','deterministic_checks','capture','consent','luna_analysis','assembly'],
    NEW.progress_json->>'stage'
  );
  IF reached > COALESCE(OLD.furthest_stage, 0) THEN
    NEW.furthest_stage := reached;
    NEW.stage_advanced_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER ds_public_audit_jobs_stage_advance
  BEFORE UPDATE OF progress_json ON public.ds_public_audit_jobs
  FOR EACH ROW EXECUTE FUNCTION public.ds_track_public_audit_stage_advance();

-- Misma firma que la 086: CREATE OR REPLACE conserva los privilegios. Un trabajo sin marca (en curso al migrar) se
-- recupera como antes.
CREATE OR REPLACE FUNCTION public.ds_recover_expired_public_audits(p_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE recovered integer;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN RAISE EXCEPTION 'invalid_public_audit_recovery_limit'; END IF;
  WITH expired AS (
    SELECT id,
      attempts >= 3 OR COALESCE(stage_advanced_at < clock_timestamp() - interval '5 minutes', false) AS exhausted
    FROM public.ds_public_audit_jobs
    WHERE state = 'running' AND lease_until <= clock_timestamp()
    ORDER BY lease_until, id FOR UPDATE SKIP LOCKED LIMIT p_limit
  ), changed AS (
    UPDATE public.ds_public_audit_jobs AS jobs
    SET state = CASE WHEN expired.exhausted THEN 'failed' ELSE 'queued' END,
      available_at = clock_timestamp(), lease_until = NULL, lease_token = NULL,
      finished_at = CASE WHEN expired.exhausted THEN clock_timestamp() ELSE NULL END,
      public_error_code = CASE WHEN expired.exhausted THEN 'lease_expired' ELSE NULL END,
      progress_json = CASE WHEN expired.exhausted THEN jobs.progress_json ELSE NULL END
    FROM expired WHERE jobs.id = expired.id RETURNING jobs.id
  ) SELECT count(*)::integer INTO recovered FROM changed;
  RETURN recovered;
END;
$$;

REVOKE ALL ON FUNCTION public.ds_track_public_audit_stage_advance() FROM PUBLIC;
