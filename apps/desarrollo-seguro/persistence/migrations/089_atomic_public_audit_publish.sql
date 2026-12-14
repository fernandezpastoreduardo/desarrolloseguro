DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.ds_public_audit_reports WHERE status = 'failed'
  ) THEN
    RAISE EXCEPTION 'public_audit_failed_report_rows_require_review';
  END IF;
  IF EXISTS (
    SELECT report_id FROM public.ds_public_audit_jobs
    WHERE report_id IS NOT NULL
    GROUP BY report_id HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'public_audit_report_has_multiple_jobs';
  END IF;
END;
$$;

ALTER TABLE public.ds_public_audit_reports
  DROP CONSTRAINT ds_public_audit_reports_status_check;
ALTER TABLE public.ds_public_audit_reports
  ADD CONSTRAINT ds_public_audit_reports_status_check
  CHECK (status IN ('complete', 'incomplete'));

CREATE UNIQUE INDEX ds_public_audit_jobs_report_id_unique
  ON public.ds_public_audit_jobs(report_id)
  WHERE report_id IS NOT NULL;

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
  inserted_rows integer;
  existing public.ds_public_audit_reports%ROWTYPE;
BEGIN
  IF p_report IS NULL OR jsonb_typeof(p_report) IS DISTINCT FROM 'object'
    OR p_report->>'policyVersion' IS DISTINCT FROM 'public-audit-published-report-v1'
    OR p_report->>'profileVersion' IS DISTINCT FROM 'public-audit-v1'
    OR p_report->>'status' IS NULL
    OR p_report->>'status' NOT IN ('complete', 'incomplete')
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
  GET DIAGNOSTICS inserted_rows = ROW_COUNT;
  IF inserted_rows = 0 THEN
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

CREATE OR REPLACE FUNCTION public.ds_publish_public_audit_report_under_lease(
  p_job_id uuid,
  p_lease_token uuid,
  p_report jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  selected_job public.ds_public_audit_jobs%ROWTYPE;
  v_report_id uuid;
  v_run_id uuid;
  v_report_status text;
  finished boolean;
  existing_report public.ds_public_audit_reports%ROWTYPE;
BEGIN
  IF p_job_id IS NULL OR p_lease_token IS NULL
    OR p_report IS NULL OR jsonb_typeof(p_report) IS DISTINCT FROM 'object'
    OR p_report->>'policyVersion' IS DISTINCT FROM 'public-audit-published-report-v1'
    OR p_report->>'profileVersion' IS DISTINCT FROM 'public-audit-v1'
    OR p_report->>'status' IS NULL
    OR p_report->>'status' NOT IN ('complete', 'incomplete')
    OR p_report->>'reportId' IS NULL OR p_report->>'runId' IS NULL
    OR p_report->>'hostname' IS NULL THEN
    RAISE EXCEPTION 'public_audit_publish_invalid';
  END IF;

  BEGIN
    v_report_id := (p_report->>'reportId')::uuid;
    v_run_id := (p_report->>'runId')::uuid;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'public_audit_publish_invalid';
  END;
  v_report_status := p_report->>'status';

  SELECT * INTO selected_job FROM public.ds_public_audit_jobs
  WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'public_audit_job_unavailable';
  END IF;

  IF selected_job.state IN ('complete', 'incomplete') THEN
    SELECT * INTO existing_report FROM public.ds_public_audit_reports
    WHERE id = v_report_id;
    IF selected_job.state = v_report_status
      AND selected_job.hostname = p_report->>'hostname'
      AND selected_job.run_id = v_run_id
      AND selected_job.report_id = v_report_id
      AND existing_report.id = v_report_id
      AND existing_report.report_json = p_report THEN
      RETURN v_report_id;
    END IF;
    RAISE EXCEPTION 'public_audit_publish_replay_conflict';
  END IF;

  IF selected_job.state <> 'running'
    OR selected_job.profile_version <> 'public-audit-v1'
    OR selected_job.lease_token <> p_lease_token
    OR selected_job.lease_until IS NULL
    OR selected_job.lease_until <= clock_timestamp() THEN
    RAISE EXCEPTION 'public_audit_lease_lost';
  END IF;
  IF selected_job.hostname <> p_report->>'hostname' THEN
    RAISE EXCEPTION 'public_audit_publish_host_mismatch';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.ds_public_audit_jobs AS jobs
    WHERE jobs.report_id = v_report_id AND jobs.id <> p_job_id
  ) THEN
    RAISE EXCEPTION 'public_audit_publish_report_already_linked';
  END IF;

  IF public.ds_store_public_audit_report(p_report) <> v_report_id THEN
    RAISE EXCEPTION 'public_audit_report_write_failed';
  END IF;
  finished := public.ds_finish_public_audit(
    p_job_id, p_lease_token, v_report_status, NULL, v_run_id, v_report_id
  );
  IF NOT finished THEN
    RAISE EXCEPTION 'public_audit_lease_lost';
  END IF;
  RETURN v_report_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_fail_public_audit(
  p_job_id uuid,
  p_lease_token uuid,
  p_error_code text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF p_error_code IS NULL OR p_error_code NOT IN (
    'capture_failed', 'consent_incomplete', 'deterministic_check_failed',
    'luna_unavailable', 'report_validation_failed', 'persistence_failed',
    'lease_expired'
  ) THEN
    RAISE EXCEPTION 'invalid_public_audit_failure_code';
  END IF;
  RETURN public.ds_finish_public_audit(
    p_job_id, p_lease_token, 'failed', p_error_code, NULL, NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ds_store_public_audit_report(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_publish_public_audit_report_under_lease(uuid, uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_fail_public_audit(uuid, uuid, text) FROM PUBLIC;
