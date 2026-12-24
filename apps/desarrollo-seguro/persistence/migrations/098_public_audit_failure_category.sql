-- Un trabajo fallido también publica su última fase (cambio de la 097 de #441, incorporado aquí). Progreso inválido o
-- ausente se lee como NULL en un fallido, para que datos antiguos no oculten el fallo; un trabajo en curso con progreso
-- inválido sigue siendo error. Misma firma que la 086: CREATE OR REPLACE conserva los privilegios.
CREATE OR REPLACE FUNCTION public.ds_read_public_audit_job(p_hostname text, p_job_id uuid)
RETURNS TABLE (
  job_id uuid, hostname text, profile_version text, state text, queued_at timestamptz,
  started_at timestamptz, finished_at timestamptz, public_error_code text,
  progress_json jsonb, report_id uuid
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  selected_job public.ds_public_audit_jobs%ROWTYPE;
  progress_valid boolean;
BEGIN
  SELECT jobs.* INTO selected_job
  FROM public.ds_public_audit_jobs AS jobs
  INNER JOIN public.ds_domains AS domains ON domains.hostname = jobs.hostname
  WHERE jobs.hostname = p_hostname AND jobs.id = p_job_id
    AND domains.opted_out_at IS NULL;
  IF NOT FOUND THEN RETURN; END IF;
  progress_valid := COALESCE(
    selected_job.progress_json->>'stage' IN ('target_resolution','navigation','capture','consent','deterministic_checks','luna_analysis','assembly')
    AND selected_job.progress_json->>'code' IN ('started','completed','partial','unavailable','failed')
    AND (SELECT count(*) FROM jsonb_object_keys(selected_job.progress_json)) = 2,
    false
  );
  IF selected_job.state = 'running' AND NOT progress_valid THEN
    RAISE EXCEPTION 'invalid_public_audit_progress';
  END IF;
  RETURN QUERY SELECT selected_job.id, selected_job.hostname, selected_job.profile_version,
    selected_job.state, selected_job.queued_at, selected_job.started_at, selected_job.finished_at,
    selected_job.public_error_code,
    CASE WHEN selected_job.state IN ('running', 'failed') AND progress_valid THEN jsonb_build_object(
      'stage', selected_job.progress_json->>'stage', 'code', selected_job.progress_json->>'code'
    ) ELSE NULL END,
    selected_job.report_id;
END;
$$;

-- T7a: categoría cerrada del fallo de un trabajo V2 (dictamen 26-27-28, 2026-12-24; especificación
-- agentic-guidelines/desarrollo-seguro/public-audit-v2-failure-categories.md). Campo propio: no amplía los siete errorCode.
-- Repetible: columna, restricciones y funciones se crean o se reemplazan sin cambiar datos ni fallar si ya existen.
ALTER TABLE public.ds_public_audit_jobs ADD COLUMN IF NOT EXISTS failure_category text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ds_public_audit_jobs'::regclass AND conname = 'ds_public_audit_jobs_failure_category_closed'
  ) THEN
    ALTER TABLE public.ds_public_audit_jobs ADD CONSTRAINT ds_public_audit_jobs_failure_category_closed
      CHECK (failure_category IS NULL OR failure_category IN (
        'network_error', 'timeout_page', 'timeout_probe', 'timeout_global', 'timeout_model', 'restricted_access',
        'reproducible_block', 'unprocessable_format', 'internal_failure', 'own_egress_failure', 'undetermined_cause'
      ));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ds_public_audit_jobs'::regclass AND conname = 'ds_public_audit_jobs_failure_category_state'
  ) THEN
    ALTER TABLE public.ds_public_audit_jobs ADD CONSTRAINT ds_public_audit_jobs_failure_category_state
      CHECK (failure_category IS NULL OR state = 'failed');
  END IF;
END;
$$;

-- Cierra el trabajo como fallido y guarda la categoría en la misma transacción. Rechaza valores fuera del vocabulario
-- antes de tocar el trabajo. Si el lease no coincide, no escribe nada.
CREATE OR REPLACE FUNCTION public.ds_fail_public_audit_with_category(
  p_job_id uuid,
  p_lease_token uuid,
  p_error_code text,
  p_failure_category text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  finished boolean;
BEGIN
  IF p_error_code IS NULL OR p_error_code NOT IN (
    'capture_failed', 'consent_incomplete', 'deterministic_check_failed',
    'luna_unavailable', 'report_validation_failed', 'persistence_failed',
    'lease_expired'
  ) THEN
    RAISE EXCEPTION 'invalid_public_audit_failure_code';
  END IF;
  IF p_failure_category IS NULL OR p_failure_category NOT IN (
    'network_error', 'timeout_page', 'timeout_probe', 'timeout_global', 'timeout_model', 'restricted_access',
    'reproducible_block', 'unprocessable_format', 'internal_failure', 'own_egress_failure', 'undetermined_cause'
  ) THEN
    RAISE EXCEPTION 'invalid_public_audit_failure_category';
  END IF;
  finished := public.ds_finish_public_audit(p_job_id, p_lease_token, 'failed', p_error_code, NULL, NULL);
  IF finished THEN
    UPDATE public.ds_public_audit_jobs SET failure_category = p_failure_category WHERE id = p_job_id;
  END IF;
  RETURN finished;
END;
$$;

-- Categoría de un trabajo fallido, sin cambiar la firma de ds_read_public_audit_job. Solo para dominios sin opt-out.
CREATE OR REPLACE FUNCTION public.ds_read_public_audit_failure_category(p_hostname text, p_job_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT jobs.failure_category
  FROM public.ds_public_audit_jobs AS jobs
  INNER JOIN public.ds_domains AS domains ON domains.hostname = jobs.hostname
  WHERE jobs.hostname = p_hostname AND jobs.id = p_job_id AND jobs.state = 'failed'
    AND domains.opted_out_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.ds_fail_public_audit_with_category(uuid, uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_failure_category(text, uuid) FROM PUBLIC;
