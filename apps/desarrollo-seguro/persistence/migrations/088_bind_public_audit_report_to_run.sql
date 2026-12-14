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
      AND reports.report_json->>'runId' = p_run_id::text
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
