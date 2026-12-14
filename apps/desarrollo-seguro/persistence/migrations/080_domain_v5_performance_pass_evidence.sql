-- A domain-v5 performance pass is supported by complete browser profiles;
-- the standalone HTTP response probe is independent and may be unavailable.
DO $$
DECLARE
  function_definition text;
  updated_definition text;
BEGIN
  SELECT pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure)
  INTO function_definition;

  updated_definition := replace(
    function_definition,
    $old$    WHEN 'DS-QUAL-02' THEN
      NEW.evidence_json->>'inspected' = 'true'
      AND NEW.evidence_json->>'responseTimeMs' ~ '^[0-9]+$'
      AND (NEW.evidence_json->>'responseTimeMs')::integer <= 2500
      AND NEW.evidence_json ? 'responseBytes'$old$,
    $new$    WHEN 'DS-QUAL-02' THEN CASE
      WHEN run_profile_version = 'domain-v5' THEN NEW.evidence_json ?& ARRAY[
        'mobileFcpMs', 'mobileSpeedIndexMs', 'mobileScoreModelVersion',
        'mobileLcpMs', 'mobileClsMilli', 'mobileTbtMs', 'mobileTtfbMs',
        'mobileTransferBytes', 'mobileScore', 'desktopFcpMs', 'desktopLcpMs',
        'desktopClsMilli', 'desktopTbtMs', 'desktopTtfbMs',
        'desktopTransferBytes', 'desktopScore'
      ]
      ELSE NEW.evidence_json->>'inspected' = 'true'
        AND NEW.evidence_json->>'responseTimeMs' ~ '^[0-9]+$'
        AND (NEW.evidence_json->>'responseTimeMs')::integer <= 2500
        AND NEW.evidence_json ? 'responseBytes'
    END$new$
  );

  IF updated_definition = function_definition
    OR position('WHEN run_profile_version = ''domain-v5'' THEN NEW.evidence_json ?& ARRAY[' IN updated_definition) = 0
    OR position('NEW.evidence_json ? ''responseBytes''' IN updated_definition) = 0
    OR position('scan_pass_evidence_insufficient_or_contradictory' IN updated_definition) = 0 THEN
    RAISE EXCEPTION 'domain_v5_performance_pass_evidence_update_failed';
  END IF;

  EXECUTE updated_definition;
END;
$$;
