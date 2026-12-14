CREATE TABLE public.ds_public_audit_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hostname text NOT NULL REFERENCES public.ds_domains(hostname),
  profile_version text NOT NULL DEFAULT 'public-audit-v1'
    CHECK (profile_version = 'public-audit-v1'),
  target_url text NOT NULL,
  state text NOT NULL DEFAULT 'queued'
    CHECK (state IN ('queued', 'running', 'complete', 'incomplete', 'failed')),
  queued_at timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  lease_token uuid,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  started_at timestamptz,
  finished_at timestamptz,
  progress_json jsonb,
  public_error_code text,
  run_id uuid,
  report_id uuid REFERENCES public.ds_public_audit_reports(id),
  CHECK ((state = 'running') = (lease_until IS NOT NULL)),
  CHECK ((state = 'running') = (lease_token IS NOT NULL)),
  CHECK ((state IN ('complete', 'incomplete', 'failed')) = (finished_at IS NOT NULL)),
  CHECK (progress_json IS NULL OR jsonb_typeof(progress_json) = 'object'),
  CHECK (octet_length(target_url) <= 2048),
  CHECK (target_url !~ '[?#]')
);

CREATE UNIQUE INDEX ds_public_audit_jobs_one_active_hostname
  ON public.ds_public_audit_jobs(hostname)
  WHERE state IN ('queued', 'running');
CREATE INDEX ds_public_audit_jobs_claimable
  ON public.ds_public_audit_jobs(available_at, queued_at, id)
  WHERE state = 'queued';

CREATE OR REPLACE FUNCTION public.ds_enqueue_public_audit(p_hostname text, p_target_url text)
RETURNS TABLE(outcome text, job_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  existing public.ds_public_audit_jobs%ROWTYPE;
  inserted_id uuid;
  registered_domains integer;
BEGIN
  IF p_hostname IS NULL OR length(p_hostname) > 253 OR p_hostname !~
    '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$'
    OR p_hostname ~ '^[0-9]+(\.[0-9]+){3}$'
    OR p_target_url IS NULL OR length(p_target_url) > 2048 OR p_target_url ~ '[?#]'
    OR p_target_url !~ '^https?://[^/:?#]+(:80|:443)?(/[^?#]*)?$'
    OR p_target_url ~ '^https://[^/]+:80(/|$)'
    OR p_target_url ~ '^http://[^/]+:443(/|$)'
    OR lower(substring(p_target_url FROM '^https?://([^/:?#]+)')) <> p_hostname THEN
    RAISE EXCEPTION 'invalid_public_audit_admission';
  END IF;

  PERFORM pg_advisory_xact_lock(728194034);
  IF NOT EXISTS (SELECT 1 FROM public.ds_domains WHERE hostname = p_hostname) THEN
    SELECT count(*)::integer INTO registered_domains FROM public.ds_domains
      WHERE enrollment = 'on_demand';
    IF registered_domains >= 1000 THEN
      RETURN QUERY SELECT 'capacity_reached'::text, NULL::uuid;
      RETURN;
    END IF;
    INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
      VALUES (p_hostname, 'on_demand', 'public-audit-v1')
      ON CONFLICT (hostname) DO NOTHING;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.ds_domains WHERE hostname = p_hostname AND opted_out_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'public_audit_domain_unavailable';
  END IF;
  SELECT * INTO existing FROM public.ds_public_audit_jobs
  WHERE hostname = p_hostname AND state IN ('queued', 'running') FOR UPDATE;
  IF FOUND THEN
    RETURN QUERY SELECT existing.state, existing.id;
    RETURN;
  END IF;
  IF (SELECT count(*) FROM public.ds_public_audit_jobs WHERE state = 'queued') >= 10 THEN
    RETURN QUERY SELECT 'capacity_reached'::text, NULL::uuid;
    RETURN;
  END IF;
  INSERT INTO public.ds_public_audit_jobs(hostname, target_url)
    VALUES (p_hostname, p_target_url) RETURNING id INTO inserted_id;
  RETURN QUERY SELECT 'queued'::text, inserted_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_claim_next_public_audit(p_lease_duration_ms integer)
RETURNS TABLE(job_id uuid, hostname text, profile_version text, target_url text, lease_token uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF p_lease_duration_ms IS NULL OR p_lease_duration_ms < 30000 OR p_lease_duration_ms > 600000 THEN
    RAISE EXCEPTION 'invalid_public_audit_lease_duration';
  END IF;
  RETURN QUERY
  WITH candidate AS (
    SELECT jobs.id FROM public.ds_public_audit_jobs AS jobs
    WHERE jobs.state = 'queued' AND jobs.available_at <= clock_timestamp()
      AND jobs.attempts < 3
    ORDER BY jobs.queued_at, jobs.id
    FOR UPDATE SKIP LOCKED LIMIT 1
  ), claimed AS (
    UPDATE public.ds_public_audit_jobs AS jobs
    SET state = 'running', lease_until = clock_timestamp() + p_lease_duration_ms * interval '1 millisecond',
      lease_token = gen_random_uuid(), attempts = attempts + 1,
      started_at = COALESCE(started_at, clock_timestamp()),
      progress_json = '{"stage":"target_resolution","code":"started"}'::jsonb
    FROM candidate WHERE jobs.id = candidate.id
    RETURNING jobs.id, jobs.hostname, jobs.profile_version, jobs.target_url, jobs.lease_token
  ) SELECT claimed.id, claimed.hostname, claimed.profile_version, claimed.target_url, claimed.lease_token
    FROM claimed;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_renew_public_audit_lease(p_job_id uuid, p_lease_token uuid, p_lease_duration_ms integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE updated_count integer;
BEGIN
  IF p_lease_duration_ms IS NULL OR p_lease_duration_ms < 30000 OR p_lease_duration_ms > 600000 THEN
    RAISE EXCEPTION 'invalid_public_audit_lease_duration';
  END IF;
  UPDATE public.ds_public_audit_jobs SET lease_until = clock_timestamp() + p_lease_duration_ms * interval '1 millisecond'
  WHERE id = p_job_id AND state = 'running' AND lease_token = p_lease_token
    AND lease_until > clock_timestamp();
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count = 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_update_public_audit_progress(p_job_id uuid, p_lease_token uuid, p_progress jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE updated_count integer;
BEGIN
  IF jsonb_typeof(p_progress) IS DISTINCT FROM 'object'
    OR p_progress->>'stage' IS NULL
    OR p_progress->>'stage' NOT IN ('target_resolution','navigation','capture','consent','deterministic_checks','luna_analysis','assembly')
    OR p_progress->>'code' IS NULL
    OR p_progress->>'code' NOT IN ('started','completed','partial','unavailable','failed')
    OR (SELECT count(*) FROM jsonb_object_keys(p_progress)) <> 2 THEN
    RAISE EXCEPTION 'invalid_public_audit_progress';
  END IF;
  UPDATE public.ds_public_audit_jobs SET progress_json = p_progress
  WHERE id = p_job_id AND state = 'running' AND lease_token = p_lease_token
    AND lease_until > clock_timestamp();
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count = 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_recover_expired_public_audits(p_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE recovered integer;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN RAISE EXCEPTION 'invalid_public_audit_recovery_limit'; END IF;
  WITH expired AS (
    SELECT id FROM public.ds_public_audit_jobs
    WHERE state = 'running' AND lease_until <= clock_timestamp()
    ORDER BY lease_until, id FOR UPDATE SKIP LOCKED LIMIT p_limit
  ), changed AS (
    UPDATE public.ds_public_audit_jobs AS jobs
    SET state = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'queued' END,
      available_at = clock_timestamp(), lease_until = NULL, lease_token = NULL,
      finished_at = CASE WHEN attempts >= 3 THEN clock_timestamp() ELSE NULL END,
      public_error_code = CASE WHEN attempts >= 3 THEN 'lease_expired' ELSE NULL END,
      progress_json = CASE WHEN attempts >= 3 THEN progress_json ELSE NULL END
    FROM expired WHERE jobs.id = expired.id RETURNING jobs.id
  ) SELECT count(*)::integer INTO recovered FROM changed;
  RETURN recovered;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_finish_public_audit(
  p_job_id uuid, p_lease_token uuid, p_state text, p_error_code text,
  p_run_id uuid, p_report_id uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE updated_count integer;
BEGIN
  IF p_state IS NULL OR p_state NOT IN ('complete', 'incomplete', 'failed')
    OR (p_state = 'failed') <> (p_error_code IS NOT NULL)
    OR (p_state = 'failed' AND p_report_id IS NOT NULL)
    OR (p_state = 'failed' AND p_error_code NOT IN ('capture_failed','consent_incomplete','deterministic_check_failed','luna_unavailable','report_validation_failed','persistence_failed','lease_expired'))
    OR (p_state IN ('complete','incomplete') AND (p_run_id IS NULL OR p_report_id IS NULL)) THEN
    RAISE EXCEPTION 'invalid_public_audit_terminal_state';
  END IF;
  IF p_report_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.ds_public_audit_reports reports
    JOIN public.ds_public_audit_jobs jobs ON jobs.hostname = reports.hostname
    WHERE jobs.id = p_job_id AND reports.id = p_report_id AND reports.status = p_state
  ) THEN RAISE EXCEPTION 'public_audit_report_not_persisted'; END IF;
  UPDATE public.ds_public_audit_jobs SET state = p_state, finished_at = clock_timestamp(),
    lease_until = NULL, lease_token = NULL, public_error_code = p_error_code,
    run_id = p_run_id, report_id = p_report_id
  WHERE id = p_job_id AND state = 'running' AND lease_token = p_lease_token
    AND lease_until > clock_timestamp();
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count = 1;
END;
$$;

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
BEGIN
  SELECT jobs.* INTO selected_job
  FROM public.ds_public_audit_jobs AS jobs
  INNER JOIN public.ds_domains AS domains ON domains.hostname = jobs.hostname
  WHERE jobs.hostname = p_hostname AND jobs.id = p_job_id
    AND domains.opted_out_at IS NULL;
  IF NOT FOUND THEN RETURN; END IF;
  IF selected_job.state = 'running' AND (
    selected_job.progress_json IS NULL
    OR selected_job.progress_json->>'stage' IS NULL
    OR selected_job.progress_json->>'stage' NOT IN ('target_resolution','navigation','capture','consent','deterministic_checks','luna_analysis','assembly')
    OR selected_job.progress_json->>'code' IS NULL
    OR selected_job.progress_json->>'code' NOT IN ('started','completed','partial','unavailable','failed')
    OR (SELECT count(*) FROM jsonb_object_keys(selected_job.progress_json)) <> 2
  ) THEN RAISE EXCEPTION 'invalid_public_audit_progress'; END IF;
  RETURN QUERY SELECT selected_job.id, selected_job.hostname, selected_job.profile_version,
    selected_job.state, selected_job.queued_at, selected_job.started_at, selected_job.finished_at,
    selected_job.public_error_code,
    CASE WHEN selected_job.state = 'running' THEN jsonb_build_object(
      'stage', selected_job.progress_json->>'stage', 'code', selected_job.progress_json->>'code'
    ) ELSE NULL END,
    selected_job.report_id;
END;
$$;

REVOKE ALL ON public.ds_public_audit_jobs FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_enqueue_public_audit(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_claim_next_public_audit(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_renew_public_audit_lease(uuid, uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_update_public_audit_progress(uuid, uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_recover_expired_public_audits(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_finish_public_audit(uuid, uuid, text, text, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_job(text, uuid) FROM PUBLIC;
