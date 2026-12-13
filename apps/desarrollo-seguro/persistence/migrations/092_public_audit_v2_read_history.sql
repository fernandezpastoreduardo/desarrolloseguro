CREATE FUNCTION public.ds_read_public_audit_v2_history(p_hostname text, p_limit integer)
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
      AND reports.report_json->>'policyVersion' = 'public-audit-published-report-v2'
      AND domains.opted_out_at IS NULL
    ORDER BY reports.completed_at DESC
    LIMIT p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.ds_read_public_audit_v2_history(text, integer)
  FROM PUBLIC, ds_read;
