CREATE FUNCTION public.ds_valid_internal_audit_diagnostic(p_value jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
STRICT
PARALLEL SAFE
SET search_path = pg_catalog, public
AS $$
DECLARE
  diagnostic_status text;
BEGIN
  IF jsonb_typeof(p_value) <> 'object' OR
     p_value->>'policyVersion' <> 'internal-audit-diagnostic-v1' OR
     pg_column_size(p_value) > 2048 THEN
    RETURN false;
  END IF;
  diagnostic_status := p_value->>'status';

  IF diagnostic_status = 'completed' THEN
    RETURN (SELECT count(*) FROM jsonb_object_keys(p_value)) = 6 AND
      p_value ?& ARRAY['policyVersion', 'status', 'stage', 'completedOperations', 'totalOperations', 'summaryStatus'] AND
      p_value->>'stage' = 'complete' AND
      p_value->>'summaryStatus' IN ('complete', 'review') AND
      jsonb_typeof(p_value->'completedOperations') = 'number' AND
      jsonb_typeof(p_value->'totalOperations') = 'number' AND
      p_value->>'completedOperations' ~ '^[1-7]$' AND
      p_value->>'totalOperations' ~ '^[1-7]$' AND
      p_value->'completedOperations' = p_value->'totalOperations';
  END IF;

  IF diagnostic_status = 'failed' THEN
    RETURN (SELECT count(*) FROM jsonb_object_keys(p_value)) IN (5, 6) AND
      p_value ?& ARRAY['policyVersion', 'status', 'stage', 'counts', 'reasonCode'] AND
      p_value - 'policyVersion' - 'status' - 'stage' - 'counts' - 'reasonCode' - 'failedOperation' = '{}'::jsonb AND
      p_value->>'stage' IN ('runtime', 'configuration') AND
      p_value->>'reasonCode' IN (
        'internal_audit_resource_unavailable', 'internal_audit_resource_invalid',
        'internal_audit_operation_not_authorized', 'internal_audit_auth_failed',
        'internal_audit_attestation_invalid', 'internal_audit_evidence_stale',
        'internal_audit_cancelled', 'internal_audit_run_failed', 'internal_audit_disabled'
      ) AND
      jsonb_typeof(p_value->'counts') = 'object' AND
      (SELECT count(*) FROM jsonb_object_keys(p_value->'counts')) = 2 AND
      p_value->'counts' ?& ARRAY['completedOperations', 'totalOperations'] AND
      jsonb_typeof(p_value->'counts'->'completedOperations') = 'number' AND
      p_value->'counts'->>'completedOperations' ~ '^(0|[1-7])$' AND
      CASE jsonb_typeof(p_value->'counts'->'totalOperations')
        WHEN 'null' THEN p_value->>'stage' = 'configuration' AND
          p_value->>'reasonCode' = 'internal_audit_disabled' AND
          p_value->'counts'->>'completedOperations' = '0' AND NOT (p_value ? 'failedOperation')
        WHEN 'number' THEN p_value->'counts'->>'totalOperations' ~ '^[1-7]$' AND
          (p_value->'counts'->>'completedOperations')::integer <=
            (p_value->'counts'->>'totalOperations')::integer
        ELSE false
      END AND
      (NOT (p_value ? 'failedOperation') OR (jsonb_typeof(p_value->'failedOperation') = 'string' AND p_value->>'failedOperation' IN (
        'infrastructure_snapshot', 'deployment_attestation', 'dependency_inventory',
        'synthetic_browser_flow', 'privacy_observation', 'ai_observation', 'performance_observation'
      ))) AND
      ((p_value->>'stage' = 'configuration' AND p_value->>'reasonCode' = 'internal_audit_disabled' AND
        p_value->'counts'->>'completedOperations' = '0' AND NOT (p_value ? 'failedOperation')) OR
       (p_value->>'stage' = 'runtime' AND p_value->>'reasonCode' <> 'internal_audit_disabled'));
  END IF;

  IF diagnostic_status = 'transport_failure' THEN
    RETURN (SELECT count(*) FROM jsonb_object_keys(p_value)) = 6 AND
      p_value ?& ARRAY['policyVersion', 'status', 'stage', 'completedOperations', 'totalOperations', 'transportFailureCode'] AND
      p_value->>'stage' IN ('transport', 'protocol') AND
      jsonb_typeof(p_value->'completedOperations') = 'null' AND
      (jsonb_typeof(p_value->'totalOperations') = 'null' OR (
        jsonb_typeof(p_value->'totalOperations') = 'number' AND
        p_value->>'totalOperations' ~ '^[1-7]$'
      )) AND
      p_value->>'transportFailureCode' IN (
        'socket_unavailable', 'timeout', 'cancelled', 'response_invalid',
        'protocol_version_unsupported', 'request_configuration_invalid'
      ) AND
      ((p_value->>'stage' = 'protocol' AND p_value->>'transportFailureCode' IN ('response_invalid', 'protocol_version_unsupported')) OR
       (p_value->>'stage' = 'transport' AND p_value->>'transportFailureCode' NOT IN ('response_invalid', 'protocol_version_unsupported')));
  END IF;
  RETURN false;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
  RETURN false;
END;
$$;

CREATE TABLE public.ds_scan_internal_audit_diagnostics (
  run_id uuid PRIMARY KEY REFERENCES public.ds_scan_runs(id) ON DELETE CASCADE,
  diagnostic_json jsonb NOT NULL CHECK (
    public.ds_valid_internal_audit_diagnostic(diagnostic_json) AND pg_column_size(diagnostic_json) <= 2048
  ),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER ds_scan_internal_audit_diagnostics_immutable
  BEFORE UPDATE OR DELETE ON public.ds_scan_internal_audit_diagnostics
  FOR EACH ROW EXECUTE FUNCTION public.ds_reject_report_mutation();

CREATE FUNCTION public.ds_complete_scan_with_provider_catalog(
  p_job_id uuid, p_lease_token uuid, p_completed_at timestamptz, p_scanner_version text,
  p_started_at timestamptz, p_verdict text, p_scope_json jsonb, p_checks_json jsonb,
  p_metrics_json jsonb, p_privacy_assessment_json jsonb, p_processor_transparency_json jsonb,
  p_internal_audit_summary_json jsonb, p_public_policy_json jsonb,
  p_public_service_comparison_json jsonb, p_legal_cookie_findings_json jsonb,
  p_provider_catalog_version text, p_first_entry_policy_access_json jsonb,
  p_internal_audit_diagnostic_json jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  report_id uuid;
  report_hostname text;
BEGIN
  IF p_internal_audit_diagnostic_json IS NOT NULL AND NOT COALESCE(
    public.ds_valid_internal_audit_diagnostic(p_internal_audit_diagnostic_json), false
  ) THEN RAISE EXCEPTION 'invalid_internal_audit_diagnostic'; END IF;
  report_id := public.ds_complete_scan_with_provider_catalog(
    p_job_id, p_lease_token, p_completed_at, p_scanner_version, p_started_at,
    p_verdict, p_scope_json, p_checks_json, p_metrics_json, p_privacy_assessment_json,
    p_processor_transparency_json, p_internal_audit_summary_json, p_public_policy_json,
    p_public_service_comparison_json, p_legal_cookie_findings_json, p_provider_catalog_version,
    p_first_entry_policy_access_json
  );
  SELECT hostname INTO report_hostname FROM public.ds_scan_runs WHERE id = report_id;
  IF p_internal_audit_diagnostic_json IS NOT NULL AND report_hostname <> 'grumphya.com' THEN
    RAISE EXCEPTION 'invalid_internal_audit_diagnostic';
  END IF;
  IF p_internal_audit_diagnostic_json IS NOT NULL THEN
    INSERT INTO public.ds_scan_internal_audit_diagnostics(run_id, diagnostic_json)
    VALUES (report_id, p_internal_audit_diagnostic_json);
  END IF;
  RETURN report_id;
END;
$$;

REVOKE ALL ON public.ds_scan_internal_audit_diagnostics FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_valid_internal_audit_diagnostic(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_complete_scan_with_provider_catalog(
  uuid, uuid, timestamptz, text, timestamptz, text, jsonb, jsonb, jsonb,
  jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text, jsonb, jsonb
) FROM PUBLIC;
