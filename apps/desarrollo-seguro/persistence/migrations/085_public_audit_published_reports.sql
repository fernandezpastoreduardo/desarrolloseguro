CREATE TABLE public.ds_public_audit_reports (
  id uuid PRIMARY KEY,
  hostname text NOT NULL REFERENCES public.ds_domains(hostname),
  profile_version text NOT NULL DEFAULT 'public-audit-v1'
    CHECK (profile_version = 'public-audit-v1'),
  status text NOT NULL CHECK (status IN ('complete', 'incomplete', 'failed')),
  completed_at timestamptz NOT NULL,
  score_value integer CHECK (score_value BETWEEN 0 AND 100),
  report_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(report_json) = 'object'),
  CHECK (report_json->>'policyVersion' = 'public-audit-published-report-v1'),
  CHECK (lower(report_json->>'reportId') = id::text),
  CHECK (report_json->>'hostname' = hostname),
  CHECK (report_json->>'profileVersion' = profile_version),
  CHECK (report_json->>'status' = status),
  CHECK ((report_json->>'completedAt')::timestamptz = completed_at),
  CHECK (
    CASE WHEN report_json->'score'->>'value' IS NULL THEN score_value IS NULL
         ELSE (report_json->'score'->>'value')::integer = score_value END
  )
);

CREATE INDEX ds_public_audit_reports_history_idx
  ON public.ds_public_audit_reports(hostname, completed_at DESC);
CREATE INDEX ds_public_audit_reports_retention_idx
  ON public.ds_public_audit_reports(completed_at);

CREATE TRIGGER ds_public_audit_reports_immutable
  BEFORE UPDATE OR DELETE ON public.ds_public_audit_reports
  FOR EACH ROW EXECUTE FUNCTION public.ds_reject_report_mutation();

CREATE OR REPLACE FUNCTION public.ds_store_public_audit_report(p_report jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  report_id uuid;
  report_host text;
  report_completed_at timestamptz;
  report_score integer;
  deleted_rows integer;
  existing public.ds_public_audit_reports%ROWTYPE;
BEGIN
  IF p_report IS NULL OR jsonb_typeof(p_report) IS DISTINCT FROM 'object'
    OR p_report->>'policyVersion' IS DISTINCT FROM 'public-audit-published-report-v1'
    OR p_report->>'profileVersion' IS DISTINCT FROM 'public-audit-v1'
    OR p_report->>'status' IS NULL
    OR p_report->>'status' NOT IN ('complete', 'incomplete', 'failed')
    OR p_report->>'reportId' IS NULL
    OR p_report->>'hostname' IS NULL
    OR p_report->>'completedAt' IS NULL THEN
    RAISE EXCEPTION 'public_audit_report_invalid';
  END IF;

  BEGIN
    report_id := (p_report->>'reportId')::uuid;
    report_completed_at := (p_report->>'completedAt')::timestamptz;
    report_score := CASE WHEN p_report->'score'->>'value' IS NULL
      THEN NULL ELSE (p_report->'score'->>'value')::integer END;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'public_audit_report_invalid';
  END;
  report_host := p_report->>'hostname';

  IF NOT EXISTS (
    SELECT 1 FROM public.ds_domains AS domains
    WHERE domains.hostname = report_host
      AND domains.enrollment = 'on_demand'
      AND domains.opted_out_at IS NULL
  ) THEN
    RAISE EXCEPTION 'public_audit_domain_unavailable';
  END IF;

  SELECT * INTO existing FROM public.ds_public_audit_reports WHERE id = report_id;
  IF FOUND THEN
    IF existing.hostname = report_host
      AND existing.profile_version = p_report->>'profileVersion'
      AND existing.status = p_report->>'status'
      AND existing.completed_at = report_completed_at
      AND existing.score_value IS NOT DISTINCT FROM report_score
      AND existing.report_json = p_report THEN
      RETURN report_id;
    END IF;
    RAISE EXCEPTION 'public_audit_report_id_conflict';
  END IF;

  INSERT INTO public.ds_public_audit_reports
    (id, hostname, profile_version, status, completed_at, score_value, report_json)
  VALUES
    (report_id, report_host, p_report->>'profileVersion', p_report->>'status',
     report_completed_at, report_score, p_report)
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  IF deleted_rows = 0 THEN
    SELECT * INTO existing FROM public.ds_public_audit_reports WHERE id = report_id;
    IF existing.hostname = report_host
      AND existing.profile_version = p_report->>'profileVersion'
      AND existing.status = p_report->>'status'
      AND existing.completed_at = report_completed_at
      AND existing.score_value IS NOT DISTINCT FROM report_score
      AND existing.report_json = p_report THEN
      RETURN report_id;
    END IF;
    RAISE EXCEPTION 'public_audit_report_id_conflict';
  END IF;
  RETURN report_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_read_public_audit_report(p_report_id uuid)
RETURNS TABLE (
  report_id uuid, hostname text, profile_version text, status text,
  completed_at timestamptz, score_value integer, report_json jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT reports.id, reports.hostname, reports.profile_version, reports.status,
    reports.completed_at, reports.score_value, reports.report_json
  FROM public.ds_public_audit_reports AS reports
  INNER JOIN public.ds_domains AS domains ON domains.hostname = reports.hostname
  WHERE reports.id = p_report_id AND domains.opted_out_at IS NULL
$$;

CREATE OR REPLACE FUNCTION public.ds_read_public_audit_history(p_hostname text, p_limit integer)
RETURNS TABLE (
  report_id uuid, hostname text, profile_version text, status text,
  completed_at timestamptz, score_value integer, report_json jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF p_hostname IS NULL OR position('.' IN p_hostname) = 0
    OR p_hostname !~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$'
    OR length(p_hostname) > 253 THEN
    RAISE EXCEPTION 'invalid_public_audit_hostname';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 12 THEN
    RAISE EXCEPTION 'invalid_public_audit_history_limit';
  END IF;
  RETURN QUERY
    SELECT reports.id, reports.hostname, reports.profile_version, reports.status,
      reports.completed_at, reports.score_value, reports.report_json
    FROM public.ds_public_audit_reports AS reports
    INNER JOIN public.ds_domains AS domains ON domains.hostname = reports.hostname
    WHERE reports.hostname = p_hostname
      AND reports.profile_version = 'public-audit-v1'
      AND domains.opted_out_at IS NULL
    ORDER BY reports.completed_at DESC
    LIMIT p_limit;
END;
$$;

REVOKE ALL ON public.ds_public_audit_reports FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_store_public_audit_report(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_report(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_history(text, integer) FROM PUBLIC;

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

  DELETE FROM public.ds_public_audit_reports WHERE completed_at < p_cutoff;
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
    );
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;
  RETURN total_deleted;
END;
$$;
REVOKE ALL ON FUNCTION public.ds_purge_inactive_public_reports(timestamptz) FROM PUBLIC;
