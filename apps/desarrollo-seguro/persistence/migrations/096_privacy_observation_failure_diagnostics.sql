-- T6: códigos de diagnóstico de la observación de privacidad con navegador (privacy_browser_run_failed,
-- privacy_proxy_unavailable, privacy_runtime_config_missing). Amplía la lista admitida por ds_fail_scan parcheando
-- su definición vigente (la de la 093, que ya admite checkFailure), con la misma técnica que la 093: no se copia
-- la función entera para no perder parches anteriores.
-- Repetible: si la definición ya admite los códigos nuevos, no cambia nada y no falla.
DO $$
DECLARE
  function_definition text;
  updated_definition text;
BEGIN
  SELECT pg_get_functiondef('public.ds_fail_scan(uuid,uuid,text,integer,jsonb)'::regprocedure)
  INTO function_definition;

  IF position('''privacy_browser_run_failed''' IN function_definition) = 0 THEN
    updated_definition := replace(
      function_definition,
      $old$'database_check_constraint_failed', 'scan_evidence_invalid'
      )$old$,
      $new$'database_check_constraint_failed', 'scan_evidence_invalid',
        'privacy_browser_run_failed', 'privacy_proxy_unavailable', 'privacy_runtime_config_missing'
      )$new$
    );

    IF updated_definition = function_definition
      OR position('''privacy_browser_run_failed'', ''privacy_proxy_unavailable'', ''privacy_runtime_config_missing''' IN updated_definition) = 0
      OR position('p_failure_diagnostic ? ''checkFailure''' IN updated_definition) = 0
      OR position('scan_evidence_invalid' IN updated_definition) = 0 THEN
      RAISE EXCEPTION 'privacy_observation_failure_diagnostic_update_failed';
    END IF;

    EXECUTE updated_definition;
  END IF;
END;
$$;
