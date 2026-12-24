-- R1 / dictamen 34 (A1): retención de informes con evidencia publicada. Spec:
-- agentic-guidelines/desarrollo-seguro/public-audit-report-retention-v1.md; dictamen: legal-dictamen-34.md.
-- Repetible: DROP CONSTRAINT IF EXISTS y CREATE OR REPLACE (conservan privilegios).
-- Depende de 085, 086 y 095; no de 100, 101 ni 102.
--
-- 1. El registro de evidencias sobrevive al informe: sus columnas report_id dejan de referenciarlo. La tabla de
--    eventos sigue siendo inmutable y no se modifica.
ALTER TABLE public.ds_public_audit_evidence_retention
  DROP CONSTRAINT IF EXISTS ds_public_audit_evidence_retention_report_id_fkey;
ALTER TABLE public.ds_public_audit_evidence_retention_events
  DROP CONSTRAINT IF EXISTS ds_public_audit_evidence_retention_events_report_id_fkey;

-- 2. Las purgas ya no excluyen informes con evidencia publicada. Solo se conserva el expediente con un hold activo
--    (hold_status = 'active' en el registro de 095). Un hold levantado no bloquea.

CREATE OR REPLACE FUNCTION public.ds_purge_expired_reports(p_cutoff timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  deleted_rows integer;
  total_deleted integer := 0;
BEGIN
  IF p_cutoff > now() - interval '90 days' THEN
    RAISE EXCEPTION 'report_retention_window_not_reached';
  END IF;

  DELETE FROM public.ds_scan_metrics AS metrics
  USING public.ds_scan_runs AS runs
  WHERE metrics.run_id = runs.id AND runs.completed_at < p_cutoff;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_check_results AS checks
  USING public.ds_scan_runs AS runs
  WHERE checks.run_id = runs.id AND runs.completed_at < p_cutoff;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_scan_runs WHERE completed_at < p_cutoff;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_public_audit_reports AS reports
  WHERE reports.completed_at < p_cutoff
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_evidence_retention AS retention
      WHERE retention.report_id = reports.id AND retention.hold_status = 'active'
    );
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;
  RETURN total_deleted;
END;
$$;
REVOKE ALL ON FUNCTION public.ds_purge_expired_reports(timestamptz) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.ds_purge_inactive_public_reports(p_cutoff timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  deleted_rows integer;
  total_deleted integer := 0;
BEGIN
  IF p_cutoff > now() - interval '30 days' THEN
    RAISE EXCEPTION 'public_report_inactivity_window_not_reached';
  END IF;

  DROP TABLE IF EXISTS pg_temp.ds_inactive_public_report_candidates;
  CREATE TEMP TABLE ds_inactive_public_report_candidates(run_id uuid, job_id uuid)
    ON COMMIT DROP;

  INSERT INTO pg_temp.ds_inactive_public_report_candidates(run_id, job_id)
  SELECT reports.id, reports.job_id
  FROM public.ds_scan_runs AS reports
  INNER JOIN public.ds_domains AS domains ON domains.hostname = reports.hostname
  WHERE domains.enrollment = 'on_demand'
    AND reports.profile_version IN ('domain-v1', 'domain-v2', 'domain-v3')
    AND reports.completed_at < p_cutoff
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_beta_certifications AS certifications
      WHERE certifications.hostname = reports.hostname AND certifications.state = 'active'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_beta_certifications AS certifications
      WHERE certifications.certified_report_id = reports.id
    );

  DELETE FROM public.ds_scan_metrics AS metrics
  USING pg_temp.ds_inactive_public_report_candidates AS candidates
  WHERE metrics.run_id = candidates.run_id;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_check_results AS checks
  USING pg_temp.ds_inactive_public_report_candidates AS candidates
  WHERE checks.run_id = candidates.run_id;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_scan_runs AS reports
  USING pg_temp.ds_inactive_public_report_candidates AS candidates
  WHERE reports.id = candidates.run_id;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_scan_jobs AS jobs
  USING pg_temp.ds_inactive_public_report_candidates AS candidates
  WHERE jobs.id = candidates.job_id;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_public_audit_reports AS reports
  USING public.ds_domains AS domains
  WHERE domains.hostname = reports.hostname
    AND domains.enrollment = 'on_demand'
    AND reports.completed_at < p_cutoff
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_beta_certifications AS certifications
      WHERE certifications.hostname = reports.hostname AND certifications.state = 'active'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_beta_certifications AS certifications
      WHERE certifications.certified_report_id = reports.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_evidence_retention AS retention
      WHERE retention.report_id = reports.id AND retention.hold_status = 'active'
    );
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;
  RETURN total_deleted;
END;
$$;
REVOKE ALL ON FUNCTION public.ds_purge_inactive_public_reports(timestamptz) FROM PUBLIC;
