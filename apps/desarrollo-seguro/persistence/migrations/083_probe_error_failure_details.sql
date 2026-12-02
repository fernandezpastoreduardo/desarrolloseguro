-- Keep a bounded diagnosis when the check-result trigger rejects a probe result.
DO $$
DECLARE
  function_definition text;
  updated_definition text;
BEGIN
  SELECT pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure)
  INTO function_definition;

  updated_definition := replace(
    function_definition,
    $old$    RAISE EXCEPTION 'scan_evidence_invalid';
  END IF;

  RETURN NEW;$old$,
    $new$    RAISE EXCEPTION 'scan_evidence_invalid'
      USING DETAIL = json_build_object(
        'diagnosticKind', 'probe_error_rejected',
        'controlId', NEW.control_id,
        'status', NEW.status,
        'probeErrorCode', NEW.evidence_json->>'probeErrorCode'
      )::text;
  END IF;

  RETURN NEW;$new$
  );

  IF updated_definition = function_definition
    OR position('diagnosticKind' IN updated_definition) = 0
    OR position('probe_error_rejected' IN updated_definition) = 0
    OR position('NEW.control_id' IN updated_definition) = 0
    OR position('scan_evidence_invalid' IN updated_definition) = 0 THEN
    RAISE EXCEPTION 'probe_error_trigger_diagnostic_update_failed';
  END IF;

  EXECUTE updated_definition;
END;
$$;

-- Persist only the control, result status and bounded probe code in failure state.
DO $$
DECLARE
  function_definition text;
  updated_definition text;
BEGIN
  SELECT pg_get_functiondef('public.ds_fail_scan(uuid,uuid,text,integer,jsonb)'::regprocedure)
  INTO function_definition;

  updated_definition := replace(
    function_definition,
    $old$diagnostic_probe jsonb;
  seen_probe_operations text[] := ARRAY[]::text[];$old$,
    $new$diagnostic_probe jsonb;
  diagnostic_check jsonb;
  seen_probe_operations text[] := ARRAY[]::text[];$new$
  );

  updated_definition := replace(
    updated_definition,
    $old$p_failure_diagnostic - 'stage' - 'code' - 'probeFailures' <> '{}'::jsonb$old$,
    $new$p_failure_diagnostic - 'stage' - 'code' - 'probeFailures' - 'checkFailure' <> '{}'::jsonb$new$
  );

  updated_definition := replace(
    updated_definition,
    $old$        'database_check_constraint_failed'
      )
      OR length(p_failure_diagnostic::text) > 2048 THEN$old$,
    $new$        'database_check_constraint_failed', 'scan_evidence_invalid'
      )
      OR length(p_failure_diagnostic::text) > 2048 THEN$new$
  );

  updated_definition := replace(
    updated_definition,
    $old$        seen_probe_operations := array_append(seen_probe_operations, diagnostic_probe->>'operation');
      END LOOP;
    END IF;
  END IF;

  SELECT * INTO current_job FROM public.ds_scan_jobs$old$,
    $new$        seen_probe_operations := array_append(seen_probe_operations, diagnostic_probe->>'operation');
      END LOOP;
    END IF;
    IF p_failure_diagnostic ? 'checkFailure' THEN
      diagnostic_check := p_failure_diagnostic->'checkFailure';
      IF p_failure_diagnostic->>'stage' <> 'result_assembly'
        OR p_failure_diagnostic->>'code' <> 'scan_evidence_invalid'
        OR jsonb_typeof(diagnostic_check) <> 'object'
        OR diagnostic_check - 'controlId' - 'status' - 'probeErrorCode' <> '{}'::jsonb
        OR jsonb_typeof(diagnostic_check->'controlId') <> 'string'
        OR NOT EXISTS (
          SELECT 1 FROM public.ds_profile_controls
          WHERE control_id = diagnostic_check->>'controlId'
        )
        OR jsonb_typeof(diagnostic_check->'status') <> 'string'
        OR diagnostic_check->>'status' NOT IN ('pass', 'fail', 'unknown', 'not_applicable')
        OR jsonb_typeof(diagnostic_check->'probeErrorCode') <> 'string'
        OR diagnostic_check->>'probeErrorCode' NOT IN (
          'dns_resolution_failed', 'connection_failed', 'broker_failed', 'request_aborted',
          'request_timeout', 'response_size_limit_exceeded', 'https_request_failed',
          'http_request_failed', 'invalid_http_response', 'redirect_limit_exceeded',
          'redirect_origin_not_allowlisted', 'redirect_path_not_allowlisted',
          'tls_certificate_invalid', 'tls_handshake_failed', 'transport_failed'
        ) THEN
        RAISE EXCEPTION 'invalid_scan_failure_diagnostic';
      END IF;
    END IF;
  END IF;

  SELECT * INTO current_job FROM public.ds_scan_jobs$new$
  );

  IF updated_definition = function_definition
    OR position('diagnostic_check jsonb' IN updated_definition) = 0
    OR position('scan_evidence_invalid' IN updated_definition) = 0
    OR position('database_check_constraint_failed'', ''scan_evidence_invalid''' IN updated_definition) = 0
    OR position('p_failure_diagnostic ? ''checkFailure''' IN updated_definition) = 0
    OR position('public.ds_profile_controls' IN updated_definition) = 0
    OR position('probeErrorCode' IN updated_definition) = 0 THEN
    RAISE EXCEPTION 'probe_error_failure_diagnostic_update_failed';
  END IF;

  EXECUTE updated_definition;
END;
$$;
