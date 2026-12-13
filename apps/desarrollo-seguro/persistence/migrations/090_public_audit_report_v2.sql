ALTER TABLE public.ds_public_audit_reports
  ADD COLUMN run_json jsonb,
  ADD COLUMN capture_facts_json jsonb;

DO $$
DECLARE
  policy_constraint record;
BEGIN
  FOR policy_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.ds_public_audit_reports'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%public-audit-published-report-v1%'
  LOOP
    EXECUTE format('ALTER TABLE public.ds_public_audit_reports DROP CONSTRAINT %I', policy_constraint.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.ds_public_audit_reports
  ADD CONSTRAINT ds_public_audit_reports_policy_version_check
  CHECK (report_json->>'policyVersion' IN (
    'public-audit-published-report-v1', 'public-audit-published-report-v2'
  )),
  ADD CONSTRAINT ds_public_audit_reports_v2_aggregate_check
  CHECK (
    CASE report_json->>'policyVersion'
      WHEN 'public-audit-published-report-v1' THEN run_json IS NULL AND capture_facts_json IS NULL
      WHEN 'public-audit-published-report-v2' THEN
        jsonb_typeof(run_json) IS NOT DISTINCT FROM 'object'
        AND jsonb_typeof(capture_facts_json) IS NOT DISTINCT FROM 'object'
        AND run_json->>'policyVersion' IS NOT DISTINCT FROM 'public-audit-run-v2'
        AND run_json->>'runId' IS NOT DISTINCT FROM report_json->>'runId'
        AND run_json->>'hostname' IS NOT DISTINCT FROM report_json->>'hostname'
        AND capture_facts_json->>'contractVersion' IS NOT DISTINCT FROM '2'
        AND capture_facts_json->>'runId' IS NOT DISTINCT FROM report_json->>'runId'
        AND capture_facts_json->>'requestedHostname' IS NOT DISTINCT FROM report_json->>'hostname'
      ELSE false
    END
  );

CREATE OR REPLACE FUNCTION public.ds_store_public_audit_report_v2(p_aggregate jsonb)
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
  report_status text;
  report_run_id uuid;
  inserted_rows integer;
  existing public.ds_public_audit_reports%ROWTYPE;
  report jsonb;
  run jsonb;
  capture_facts jsonb;
BEGIN
  IF p_aggregate IS NULL OR jsonb_typeof(p_aggregate) IS DISTINCT FROM 'object'
    OR p_aggregate - ARRAY['run', 'captureFacts', 'report']::text[] <> '{}'::jsonb THEN
    RAISE EXCEPTION 'public_audit_report_aggregate_invalid';
  END IF;

  report := p_aggregate->'report';
  run := p_aggregate->'run';
  capture_facts := p_aggregate->'captureFacts';
  IF jsonb_typeof(report) IS DISTINCT FROM 'object'
    OR jsonb_typeof(run) IS DISTINCT FROM 'object'
    OR jsonb_typeof(capture_facts) IS DISTINCT FROM 'object'
    OR report->>'policyVersion' IS DISTINCT FROM 'public-audit-published-report-v2'
    OR report->>'profileVersion' IS DISTINCT FROM 'public-audit-v1'
    OR report->>'status' IS NULL OR report->>'status' NOT IN ('complete', 'incomplete')
    OR report->>'reportId' IS NULL OR report->>'runId' IS NULL
    OR report->>'hostname' IS NULL OR report->>'completedAt' IS NULL
    OR run->>'policyVersion' IS DISTINCT FROM 'public-audit-run-v2'
    OR run->>'runId' IS DISTINCT FROM report->>'runId'
    OR run->>'hostname' IS DISTINCT FROM report->>'hostname'
    OR run->>'profileVersion' IS DISTINCT FROM 'public-audit-v1'
    OR capture_facts->>'contractVersion' IS DISTINCT FROM '2'
    OR capture_facts->>'runId' IS DISTINCT FROM report->>'runId'
    OR capture_facts->>'requestedHostname' IS DISTINCT FROM report->>'hostname' THEN
    RAISE EXCEPTION 'public_audit_report_aggregate_invalid';
  END IF;
  -- This also protects direct publisher calls that bypass the compact-JSON
  -- limit checked by the TypeScript store. jsonb's text rendering is
  -- conservative because it includes formatting spaces.
  IF octet_length(convert_to(p_aggregate::text, 'UTF8')) > 16777216 THEN
    RAISE EXCEPTION 'public_audit_report_aggregate_too_large';
  END IF;

  BEGIN
    report_id := (report->>'reportId')::uuid;
    report_run_id := (report->>'runId')::uuid;
    report_completed_at := (report->>'completedAt')::timestamptz;
    report_score := CASE WHEN report->'score'->>'value' IS NULL
      THEN NULL ELSE (report->'score'->>'value')::integer END;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'public_audit_report_aggregate_invalid';
  END;
  report_host := report->>'hostname';
  report_status := report->>'status';

  IF NOT EXISTS (
    SELECT 1 FROM public.ds_domains AS domains
    WHERE domains.hostname = report_host AND domains.opted_out_at IS NULL
  ) THEN
    RAISE EXCEPTION 'public_audit_domain_unavailable';
  END IF;

  SELECT * INTO existing FROM public.ds_public_audit_reports WHERE id = report_id;
  IF FOUND THEN
    IF existing.hostname = report_host
      AND existing.profile_version = report->>'profileVersion'
      AND existing.status = report_status
      AND existing.completed_at = report_completed_at
      AND existing.score_value IS NOT DISTINCT FROM report_score
      AND existing.report_json = report
      AND existing.run_json = run
      AND existing.capture_facts_json = capture_facts THEN
      RETURN report_id;
    END IF;
    RAISE EXCEPTION 'public_audit_report_id_conflict';
  END IF;

  INSERT INTO public.ds_public_audit_reports
    (id, hostname, profile_version, status, completed_at, score_value,
     report_json, run_json, capture_facts_json)
  VALUES
    (report_id, report_host, report->>'profileVersion', report_status,
     report_completed_at, report_score, report, run, capture_facts)
  ON CONFLICT (id) DO NOTHING;
  GET DIAGNOSTICS inserted_rows = ROW_COUNT;
  IF inserted_rows = 0 THEN
    SELECT * INTO existing FROM public.ds_public_audit_reports WHERE id = report_id;
    IF existing.hostname = report_host
      AND existing.profile_version = report->>'profileVersion'
      AND existing.status = report_status
      AND existing.completed_at = report_completed_at
      AND existing.score_value IS NOT DISTINCT FROM report_score
      AND existing.report_json = report
      AND existing.run_json = run
      AND existing.capture_facts_json = capture_facts THEN
      RETURN report_id;
    END IF;
    RAISE EXCEPTION 'public_audit_report_id_conflict';
  END IF;
  RETURN report_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_publish_public_audit_report_v2_under_lease(
  p_job_id uuid,
  p_lease_token uuid,
  p_aggregate jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  selected_job public.ds_public_audit_jobs%ROWTYPE;
  report jsonb;
  v_report_id uuid;
  run_id uuid;
  report_status text;
  existing public.ds_public_audit_reports%ROWTYPE;
  finished boolean;
BEGIN
  IF p_job_id IS NULL OR p_lease_token IS NULL
    OR jsonb_typeof(p_aggregate) IS DISTINCT FROM 'object'
    OR p_aggregate - ARRAY['run', 'captureFacts', 'report']::text[] <> '{}'::jsonb
    OR (p_aggregate ?& ARRAY['run', 'captureFacts', 'report']::text[]) IS NOT TRUE
    OR jsonb_typeof(p_aggregate->'report') IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'public_audit_publish_invalid';
  END IF;
  report := p_aggregate->'report';
  BEGIN
    v_report_id := (report->>'reportId')::uuid;
    run_id := (report->>'runId')::uuid;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'public_audit_publish_invalid';
  END;
  report_status := report->>'status';

  SELECT * INTO selected_job FROM public.ds_public_audit_jobs
  WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'public_audit_job_unavailable';
  END IF;

  IF selected_job.state IN ('complete', 'incomplete') THEN
    SELECT * INTO existing FROM public.ds_public_audit_reports WHERE id = v_report_id;
    IF selected_job.state = report_status
      AND selected_job.hostname = report->>'hostname'
      AND selected_job.run_id = run_id
      AND selected_job.report_id = v_report_id
      AND existing.id = v_report_id
      AND existing.report_json = report
      AND existing.run_json = p_aggregate->'run'
      AND existing.capture_facts_json = p_aggregate->'captureFacts' THEN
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
  IF selected_job.hostname <> report->>'hostname' THEN
    RAISE EXCEPTION 'public_audit_publish_host_mismatch';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.ds_public_audit_jobs AS jobs
    WHERE jobs.report_id = v_report_id AND jobs.id <> p_job_id
  ) THEN
    RAISE EXCEPTION 'public_audit_publish_report_already_linked';
  END IF;

  IF public.ds_store_public_audit_report_v2(p_aggregate) <> v_report_id THEN
    RAISE EXCEPTION 'public_audit_report_write_failed';
  END IF;
  finished := public.ds_finish_public_audit(
    p_job_id, p_lease_token, report_status, NULL, run_id, v_report_id
  );
  IF NOT finished THEN
    RAISE EXCEPTION 'public_audit_lease_lost';
  END IF;
  RETURN v_report_id;
END;
$$;

DROP FUNCTION public.ds_read_public_audit_report(uuid);
CREATE FUNCTION public.ds_read_public_audit_report(p_report_id uuid)
RETURNS TABLE (
  report_id uuid, hostname text, profile_version text, status text,
  completed_at timestamptz, score_value integer, report_json jsonb,
  run_json jsonb, capture_facts_json jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT reports.id, reports.hostname, reports.profile_version, reports.status,
    reports.completed_at, reports.score_value, reports.report_json,
    reports.run_json, reports.capture_facts_json
  FROM public.ds_public_audit_reports AS reports
  INNER JOIN public.ds_domains AS domains ON domains.hostname = reports.hostname
  WHERE reports.id = p_report_id AND domains.opted_out_at IS NULL
$$;

DROP FUNCTION public.ds_read_public_audit_history(text, integer);
CREATE FUNCTION public.ds_read_public_audit_history(p_hostname text, p_limit integer)
RETURNS TABLE (
  report_id uuid, hostname text, profile_version text, status text,
  completed_at timestamptz, score_value integer, report_json jsonb,
  run_json jsonb, capture_facts_json jsonb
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
      reports.completed_at, reports.score_value, reports.report_json,
      reports.run_json, reports.capture_facts_json
    FROM public.ds_public_audit_reports AS reports
    INNER JOIN public.ds_domains AS domains ON domains.hostname = reports.hostname
    WHERE reports.hostname = p_hostname
      AND reports.profile_version = 'public-audit-v1'
      AND domains.opted_out_at IS NULL
    ORDER BY reports.completed_at DESC
    LIMIT p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.ds_store_public_audit_report_v2(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_publish_public_audit_report_v2_under_lease(uuid, uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_report(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_history(text, integer) FROM PUBLIC;
