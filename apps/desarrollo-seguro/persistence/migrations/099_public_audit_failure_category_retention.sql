-- T7c: purga de la categoría de fallo de trabajos V2 a los 90 días (dictamen 27.9; especificación
-- agentic-guidelines/desarrollo-seguro/public-audit-v2-failure-categories.md, sección 8).
-- Solo pone failure_category a NULL en trabajos failed cuyo finished_at es anterior al corte. No borra filas ni toca
-- otras columnas. Repetible: CREATE OR REPLACE.
CREATE OR REPLACE FUNCTION public.ds_purge_failed_job_categories(p_cutoff timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  cleared_rows integer;
BEGIN
  IF p_cutoff > now() - interval '90 days' THEN
    RAISE EXCEPTION 'public_failure_category_retention_window_not_reached';
  END IF;

  UPDATE public.ds_public_audit_jobs AS jobs
  SET failure_category = NULL
  WHERE jobs.state = 'failed'
    AND jobs.failure_category IS NOT NULL
    AND jobs.finished_at < p_cutoff;
  GET DIAGNOSTICS cleared_rows = ROW_COUNT;
  RETURN cleared_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.ds_purge_failed_job_categories(timestamptz) FROM PUBLIC;
