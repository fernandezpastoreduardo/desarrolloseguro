ALTER TABLE public.ds_public_audit_reports
  ADD CONSTRAINT ds_public_audit_reports_v2_distinct_report_id_check
  CHECK (
    CASE report_json->>'policyVersion'
      WHEN 'public-audit-published-report-v1' THEN true
      WHEN 'public-audit-published-report-v2' THEN
        report_json->>'reportId' IS DISTINCT FROM report_json->>'runId'
      ELSE false
    END
  );
