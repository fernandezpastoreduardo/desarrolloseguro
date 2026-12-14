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
