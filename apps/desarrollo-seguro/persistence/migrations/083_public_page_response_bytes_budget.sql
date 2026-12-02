-- Keep the persistence validator aligned with the bounded public HTML response
-- accepted by the scanner. All other count evidence remains capped at 100,000.
DO $$
DECLARE
  function_definition text;
  updated_definition text;
BEGIN
  SELECT pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure)
  INTO function_definition;

  updated_definition := replace(
    function_definition,
    $old$        WHEN 'responseBytes' THEN 'count'$old$,
    $new$        WHEN 'responseBytes' THEN 'response_bytes'$new$
  );

  updated_definition := replace(
    updated_definition,
    $old$    ELSIF evidence_rule IN ('count', 'http_status')$old$,
    $new$    ELSIF evidence_rule IN ('count', 'http_status', 'response_bytes')$new$
  );

  updated_definition := replace(
    updated_definition,
    $old$          WHEN evidence_rule = 'http_status' THEN 599
          ELSE 100000$old$,
    $new$          WHEN evidence_rule = 'http_status' THEN 599
          WHEN evidence_rule = 'response_bytes' THEN 1048576
          ELSE 100000$new$
  );

  IF updated_definition = function_definition
    OR position('WHEN ''responseBytes'' THEN ''response_bytes''' IN updated_definition) = 0
    OR position('''count'', ''http_status'', ''response_bytes''' IN updated_definition) = 0
    OR position('WHEN evidence_rule = ''response_bytes'' THEN 1048576' IN updated_definition) = 0 THEN
    RAISE EXCEPTION 'public_page_response_bytes_budget_contract_update_failed';
  END IF;

  EXECUTE updated_definition;
END;
$$;
