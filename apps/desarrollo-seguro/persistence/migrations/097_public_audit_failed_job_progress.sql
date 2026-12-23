-- A failed job also publishes its last phase. Invalid or missing progress reads as NULL there, so that old data
-- never hides the failure itself; a running job with invalid progress is still an error.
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

REVOKE ALL ON FUNCTION public.ds_read_public_audit_job(text, uuid) FROM PUBLIC;
