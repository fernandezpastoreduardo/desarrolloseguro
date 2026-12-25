-- FLW2 (T4): fase en la que se detuvo un trabajo V2 fallido. Especificación:
-- agentic-guidelines/desarrollo-seguro/public-audit-v2-progress-steps.md (sección 3, «Fallos»).
-- Campo aditivo: la columna es nula salvo en trabajos `failed`. Se fija en la transición a `failed` desde el último
-- progreso válido; un progreso ausente o inválido deja la fase en NULL. No cambia ninguna respuesta por sí misma.
-- Repetible: columna, restricciones, funciones y trigger se crean o se reemplazan sin fallar si ya existen; el relleno
-- solo toca trabajos fallidos sin fase.

ALTER TABLE public.ds_public_audit_jobs ADD COLUMN IF NOT EXISTS failure_stage text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ds_public_audit_jobs'::regclass AND conname = 'ds_public_audit_jobs_failure_stage_closed'
  ) THEN
    ALTER TABLE public.ds_public_audit_jobs ADD CONSTRAINT ds_public_audit_jobs_failure_stage_closed
      CHECK (failure_stage IS NULL OR failure_stage IN (
        'target_resolution', 'navigation', 'capture', 'consent', 'deterministic_checks', 'luna_analysis', 'assembly'
      ));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ds_public_audit_jobs'::regclass AND conname = 'ds_public_audit_jobs_failure_stage_state'
  ) THEN
    ALTER TABLE public.ds_public_audit_jobs ADD CONSTRAINT ds_public_audit_jobs_failure_stage_state
      CHECK (failure_stage IS NULL OR state = 'failed');
  END IF;
END;
$$;

-- Fase de un progreso si es válido (objeto de dos claves, fase y código cerrados); NULL en otro caso.
CREATE OR REPLACE FUNCTION public.ds_public_audit_progress_stage(p_progress jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF p_progress IS NULL OR jsonb_typeof(p_progress) <> 'object' THEN RETURN NULL; END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(p_progress)) <> 2 THEN RETURN NULL; END IF;
  IF NOT COALESCE(p_progress->>'stage' IN (
    'target_resolution', 'navigation', 'capture', 'consent', 'deterministic_checks', 'luna_analysis', 'assembly'
  ), false) THEN RETURN NULL; END IF;
  IF NOT COALESCE(p_progress->>'code' IN ('started', 'completed', 'partial', 'unavailable', 'failed'), false) THEN
    RETURN NULL;
  END IF;
  RETURN p_progress->>'stage';
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_stamp_public_audit_failure_stage()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.state = 'failed' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.failure_stage := public.ds_public_audit_progress_stage(NEW.progress_json);
    ELSIF OLD.state IS DISTINCT FROM 'failed' THEN
      NEW.failure_stage := public.ds_public_audit_progress_stage(NEW.progress_json);
    END IF;
  ELSE
    NEW.failure_stage := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ds_public_audit_jobs_stamp_failure_stage ON public.ds_public_audit_jobs;
CREATE TRIGGER ds_public_audit_jobs_stamp_failure_stage
  BEFORE INSERT OR UPDATE OF state ON public.ds_public_audit_jobs
  FOR EACH ROW EXECUTE FUNCTION public.ds_stamp_public_audit_failure_stage();

-- Relleno de trabajos fallidos anteriores a la migración con su último progreso válido.
UPDATE public.ds_public_audit_jobs AS jobs
SET failure_stage = public.ds_public_audit_progress_stage(jobs.progress_json)
WHERE jobs.state = 'failed' AND jobs.failure_stage IS NULL AND jobs.progress_json IS NOT NULL;

-- Fase de un trabajo fallido, sin cambiar ds_read_public_audit_job. Solo para dominios sin opt-out.
CREATE OR REPLACE FUNCTION public.ds_read_public_audit_failure_stage(p_hostname text, p_job_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT jobs.failure_stage
  FROM public.ds_public_audit_jobs AS jobs
  INNER JOIN public.ds_domains AS domains ON domains.hostname = jobs.hostname
  WHERE jobs.hostname = p_hostname AND jobs.id = p_job_id AND jobs.state = 'failed'
    AND domains.opted_out_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.ds_public_audit_progress_stage(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_stamp_public_audit_failure_stage() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_failure_stage(text, uuid) FROM PUBLIC;
