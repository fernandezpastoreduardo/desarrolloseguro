-- A failed standalone HTTP probe may coexist with a complete successful
-- domain-v5 browser performance measurement. Preserve its bounded diagnostic.
DO $$
DECLARE
  function_definition text;
  updated_definition text;
BEGIN
  SELECT pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure)
  INTO function_definition;

  updated_definition := replace(
    function_definition,
    $old$  IF NEW.evidence_json ? 'probeErrorCode' AND NEW.status <> 'unknown' THEN
    RAISE EXCEPTION 'scan_evidence_invalid';
  END IF;$old$,
    $new$  IF NEW.evidence_json ? 'probeErrorCode'
    AND NEW.status <> 'unknown'
    AND NOT (
      NEW.control_id = 'DS-QUAL-02'
      AND run_profile_version = 'domain-v5'
      AND NEW.status = 'pass'
      AND NEW.evidence_json ?& ARRAY[
        'mobileFcpMs', 'mobileSpeedIndexMs', 'mobileScoreModelVersion',
        'mobileLcpMs', 'mobileClsMilli', 'mobileTbtMs', 'mobileTtfbMs',
        'mobileTransferBytes', 'mobileScore', 'desktopFcpMs', 'desktopLcpMs',
        'desktopClsMilli', 'desktopTbtMs', 'desktopTtfbMs',
        'desktopTransferBytes', 'desktopScore'
      ]
    ) THEN
    RAISE EXCEPTION 'scan_evidence_invalid';
  END IF;$new$
  );

  IF updated_definition = function_definition
    OR position('NEW.control_id = ''DS-QUAL-02''' IN updated_definition) = 0
    OR position('run_profile_version = ''domain-v5''' IN updated_definition) = 0
    OR position('NEW.evidence_json ?& ARRAY[' IN updated_definition) = 0
    OR position('scan_evidence_invalid' IN updated_definition) = 0 THEN
    RAISE EXCEPTION 'domain_v5_performance_probe_error_contract_update_failed';
  END IF;

  EXECUTE updated_definition;
END;
$$;
