-- A transport error must take precedence over profile-specific summaries, as
-- it does in Core. Otherwise a domain-v5 performance result that includes both
-- diagnostics and a probeErrorCode is rejected and the whole scan is retried.
CREATE OR REPLACE FUNCTION public.ds_probe_error_summary(p_code text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog, public
AS $function$
  SELECT CASE p_code
    WHEN 'dns_resolution_failed' THEN 'no se pudo resolver el dominio'
    WHEN 'connection_failed' THEN 'no se pudo completar la conexión'
    WHEN 'broker_failed' THEN 'el servicio de medición no respondió'
    WHEN 'request_aborted' THEN 'la prueba se interrumpió'
    WHEN 'request_timeout' THEN 'se agotó el tiempo de espera'
    WHEN 'response_size_limit_exceeded' THEN 'la respuesta superó el límite permitido'
    WHEN 'https_request_failed' THEN 'falló la solicitud HTTPS'
    WHEN 'http_request_failed' THEN 'falló la solicitud de prueba'
    WHEN 'invalid_http_response' THEN 'se recibió una respuesta no válida'
    WHEN 'redirect_limit_exceeded' THEN 'se superó el límite de redirecciones'
    WHEN 'redirect_origin_not_allowlisted' THEN 'la redirección salió del dominio permitido'
    WHEN 'redirect_path_not_allowlisted' THEN 'la redirección salió de la ruta permitida'
    WHEN 'tls_certificate_invalid' THEN 'el certificado no pasó la comprobación'
    WHEN 'tls_handshake_failed' THEN 'el servidor rechazó la negociación de cifrado'
    WHEN 'transport_failed' THEN 'se produjo un error de transporte'
    ELSE 'la prueba no pudo completarse'
  END
$function$;

REVOKE ALL ON FUNCTION public.ds_probe_error_summary(text) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ds_worker') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ds_probe_error_summary(text) TO ds_worker';
  END IF;
END;
$$;

DO $$
DECLARE
  function_definition text;
  updated_definition text;
  expected_summary_start text := 'expected_summary := CASE';
  prioritized_summary_start text := $replacement$expected_summary := CASE
      WHEN NEW.status = 'unknown' AND NEW.evidence_json ? 'probeErrorCode' THEN
        'El lector no pudo completar esta comprobación: '
        || public.ds_probe_error_summary(NEW.evidence_json->>'probeErrorCode') || '.'$replacement$;
BEGIN
  SELECT pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure)
  INTO function_definition;

  updated_definition := replace(
    function_definition,
    expected_summary_start,
    prioritized_summary_start
  );

  IF updated_definition = function_definition
    OR position('public.ds_probe_error_summary(NEW.evidence_json->>''probeErrorCode'')' IN updated_definition) = 0
    OR position('scan_check_summary_not_allowlisted' IN updated_definition) = 0 THEN
    RAISE EXCEPTION 'probe_error_summary_precedence_update_failed';
  END IF;

  EXECUTE updated_definition;
END;
$$;
