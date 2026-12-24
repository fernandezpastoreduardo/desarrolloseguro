-- R1 / dictamen 34 (A1) y decisión del desarrollador (2026-12-24): resumen con huella tras 90 días, sustitución,
-- 12 meses y hold. Spec: agentic-guidelines/desarrollo-seguro/public-audit-report-retention-v1.md.
-- Repetible: CREATE TABLE IF NOT EXISTS, DROP ... IF EXISTS antes de crear, CREATE OR REPLACE.
-- Depende de 085, 086 y 095; no de 100, 101 ni 102.

-- 1. El registro de evidencias sobrevive al informe: sus columnas report_id dejan de referenciarlo.
ALTER TABLE public.ds_public_audit_evidence_retention
  DROP CONSTRAINT IF EXISTS ds_public_audit_evidence_retention_report_id_fkey;
ALTER TABLE public.ds_public_audit_evidence_retention_events
  DROP CONSTRAINT IF EXISTS ds_public_audit_evidence_retention_events_report_id_fkey;

-- 2. Resumen con huella. No contiene report_json, hallazgos, evidencias ni capturas.
CREATE TABLE IF NOT EXISTS public.ds_public_audit_report_summaries (
  report_id uuid PRIMARY KEY,
  hostname text NOT NULL,
  profile_version text NOT NULL,
  status text NOT NULL CHECK (status IN ('complete', 'incomplete')),
  completed_at timestamptz NOT NULL,
  score_value integer CHECK (score_value BETWEEN 0 AND 100),
  report_sha256 text NOT NULL CHECK (report_sha256 ~ '^[0-9a-f]{64}$'),
  summarized_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ds_public_audit_report_summaries_hostname_idx
  ON public.ds_public_audit_report_summaries(hostname, completed_at);

CREATE OR REPLACE FUNCTION public.ds_reject_report_summary_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  -- Solo el propietario del esquema puede borrar (plazo de 12 meses); ningún UPDATE.
  IF TG_OP = 'DELETE' AND current_user = pg_get_userbyid(
    (SELECT relowner FROM pg_class WHERE oid = TG_RELID)
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'public_audit_report_summary_immutable';
END;
$$;

DROP TRIGGER IF EXISTS ds_public_audit_report_summaries_immutable ON public.ds_public_audit_report_summaries;
CREATE TRIGGER ds_public_audit_report_summaries_immutable
  BEFORE UPDATE OR DELETE ON public.ds_public_audit_report_summaries
  FOR EACH ROW EXECUTE FUNCTION public.ds_reject_report_summary_mutation();

-- 3. Purga de 90 días: resumen con huella antes de eliminar el detalle; sustitución; hold; 12 meses.
-- El valor devuelto cuenta solo informes, runs, checks y métricas (como antes); los resúmenes no se cuentan.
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

  -- Resumen: solo para informes vencidos, no sustituidos y sin hold activo. Se calcula antes de borrar el detalle.
  INSERT INTO public.ds_public_audit_report_summaries
    (report_id, hostname, profile_version, status, completed_at, score_value, report_sha256)
  SELECT reports.id, reports.hostname, reports.profile_version, reports.status, reports.completed_at,
    reports.score_value, encode(sha256(convert_to(reports.report_json::text, 'UTF8')), 'hex')
  FROM public.ds_public_audit_reports AS reports
  WHERE reports.completed_at < p_cutoff
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_reports AS newer
      WHERE newer.hostname = reports.hostname AND newer.completed_at > reports.completed_at
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_evidence_retention AS retention
      WHERE retention.report_id = reports.id AND retention.hold_status = 'active'
    )
  ON CONFLICT (report_id) DO NOTHING;

  DELETE FROM public.ds_public_audit_reports AS reports
  WHERE reports.completed_at < p_cutoff
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_evidence_retention AS retention
      WHERE retention.report_id = reports.id AND retention.hold_status = 'active'
    );
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  -- Resúmenes: fuera a los 12 meses, o cuando el dominio tiene un informe o resumen posterior (sustitución). Hold activo lo impide.
  DELETE FROM public.ds_public_audit_report_summaries AS summaries
  WHERE (
      summaries.completed_at < now() - interval '12 months'
      OR EXISTS (
        SELECT 1 FROM public.ds_public_audit_reports AS newer
        WHERE newer.hostname = summaries.hostname AND newer.completed_at > summaries.completed_at
      )
      OR EXISTS (
        SELECT 1 FROM public.ds_public_audit_report_summaries AS newer
        WHERE newer.hostname = summaries.hostname AND newer.completed_at > summaries.completed_at
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_evidence_retention AS retention
      WHERE retention.report_id = summaries.report_id AND retention.hold_status = 'active'
    );
  RETURN total_deleted;
END;
$$;
REVOKE ALL ON FUNCTION public.ds_purge_expired_reports(timestamptz) FROM PUBLIC;

-- 4. Purga de inactividad (30 días, dominios on_demand): sin resumen; el dictamen no la regula. Hold activo la impide.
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
