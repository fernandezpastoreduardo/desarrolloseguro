-- RET1: la purga de inactividad de 30 días tampoco borra los informes antiguos de dominio (domain-v1 a v3), que
-- tienen enlace público. Solo la purga de 90 días los borra. Spec:
-- agentic-guidelines/desarrollo-seguro/public-audit-report-retention-v1.md.
-- Nombre nuevo porque la 107 de mac/int5b vuelve a definir ds_purge_inactive_public_reports borrando ejecuciones si se
-- aplica después de esta. Repetible: CREATE OR REPLACE.

-- Trabajos completados cuya ejecución ya borró la purga de 90 días. completeScan crea la ejecución y completa el
-- trabajo a la vez: un trabajo completado sin ejecución solo puede venir de una purga.
CREATE OR REPLACE FUNCTION public.ds_purge_orphan_public_scan_jobs(p_cutoff timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  deleted_rows integer;
BEGIN
  IF p_cutoff > now() - interval '30 days' THEN
    RAISE EXCEPTION 'public_report_inactivity_window_not_reached';
  END IF;

  DELETE FROM public.ds_scan_jobs AS jobs
  USING public.ds_domains AS domains
  WHERE domains.hostname = jobs.hostname
    AND domains.enrollment = 'on_demand'
    AND jobs.profile_version IN ('domain-v1', 'domain-v2', 'domain-v3')
    AND jobs.state = 'completed'
    AND jobs.finished_at < p_cutoff
    AND NOT EXISTS (SELECT 1 FROM public.ds_scan_runs AS runs WHERE runs.job_id = jobs.id);
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  RETURN deleted_rows;
END;
$$;
REVOKE ALL ON FUNCTION public.ds_purge_orphan_public_scan_jobs(timestamptz) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.ds_purge_inactive_public_reports(p_cutoff timestamptz)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT public.ds_purge_orphan_public_scan_jobs(p_cutoff)
$$;
REVOKE ALL ON FUNCTION public.ds_purge_inactive_public_reports(timestamptz) FROM PUBLIC;
