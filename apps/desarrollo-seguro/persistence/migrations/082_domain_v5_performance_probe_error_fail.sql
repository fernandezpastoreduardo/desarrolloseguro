-- A standalone HTTP probe failure is independent of complete browser performance evidence.
-- Preserve complete browser results and independently proven slow HTTP failures.
DO $$
DECLARE
  function_definition text;
  updated_definition text;
BEGIN
  SELECT pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure)
  INTO function_definition;

  updated_definition := replace(
    function_definition,
    $old$      AND NEW.status = 'pass'
      AND NEW.evidence_json ?& ARRAY[
        'mobileFcpMs', 'mobileSpeedIndexMs', 'mobileScoreModelVersion',$old$,
    $new$      AND (
        (NEW.status IN ('pass', 'fail') AND NEW.evidence_json ?& ARRAY[
          'mobileFcpMs', 'mobileSpeedIndexMs', 'mobileScoreModelVersion',$new$
  );

  updated_definition := replace(
    updated_definition,
    $old$        'desktopTransferBytes', 'desktopScore'
      ]
    ) THEN$old$,
    $new$          'desktopTransferBytes', 'desktopScore'
        ])
        OR (
          NEW.status = 'fail'
          AND NEW.evidence_json->>'responseTimeMs' ~ '^[0-9]{1,9}$'
          AND (NEW.evidence_json->>'responseTimeMs')::integer > 2500
        )
      )
    ) THEN$new$
  );

  IF updated_definition = function_definition
    OR position('NEW.status = ''fail''' IN updated_definition) = 0
    OR position('responseTimeMs' IN updated_definition) = 0
    OR position('NEW.evidence_json ?& ARRAY[' IN updated_definition) = 0
    OR strpos(updated_definition, 'desktopTransferBytes') = 0
    OR position('scan_evidence_invalid' IN updated_definition) = 0 THEN
    RAISE EXCEPTION 'domain_v5_performance_probe_error_fail_contract_update_failed';
  END IF;

  EXECUTE updated_definition;
END;
$$;
