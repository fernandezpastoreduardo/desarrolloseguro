-- Keep the PostgreSQL trust boundary in sync with the bounded diagnostic
-- summaries generated for incomplete domain-v5 performance measurements.
CREATE OR REPLACE FUNCTION public.ds_domain_v5_performance_profile_summary(
  p_evidence jsonb,
  p_profile text
)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog, public
AS $function$
  WITH profile AS (
    SELECT
      CASE p_profile
        WHEN 'mobile' THEN 'Móvil'
        WHEN 'desktop' THEN 'Escritorio'
        ELSE NULL
      END AS label,
      p_evidence->>(p_profile || 'DiagnosticCode') AS diagnostic_code,
      CASE
        WHEN p_evidence->>(p_profile || 'MissingMetricsMask') ~ '^(0|[1-9][0-9]{0,2})$'
          THEN (p_evidence->>(p_profile || 'MissingMetricsMask'))::integer
        ELSE 0
      END AS missing_mask
  ), missing_metrics AS (
    SELECT string_agg(metric.label, ', ' ORDER BY metric.bit_index) AS labels
    FROM profile
    CROSS JOIN (VALUES
      (0, 'FCP'),
      (1, 'Speed Index'),
      (2, 'LCP'),
      (3, 'CLS'),
      (4, 'TBT'),
      (5, 'TTFB'),
      (6, 'bytes transferidos'),
      (7, 'puntuación')
    ) AS metric(bit_index, label)
    WHERE (profile.missing_mask & (1 << metric.bit_index)) <> 0
  )
  SELECT CASE
    WHEN profile.label IS NULL OR profile.diagnostic_code IS NULL THEN NULL
    ELSE profile.label || ': ' || CASE
      WHEN profile.diagnostic_code = 'required_measurement_missing'
        AND missing_metrics.labels IS NOT NULL
        THEN 'faltan ' || missing_metrics.labels
      WHEN profile.diagnostic_code = 'observation_budget_exhausted'
        THEN 'se agotó el presupuesto de observación'
      WHEN profile.diagnostic_code = 'observation_stopped_early'
        THEN 'la observación se detuvo antes de completar el perfil'
      WHEN profile.diagnostic_code = 'request_budget_exceeded'
        THEN 'se superó el presupuesto de solicitudes'
      WHEN profile.diagnostic_code = 'required_measurement_missing'
        THEN 'faltan mediciones requeridas'
      WHEN profile.diagnostic_code = 'browser_timeout'
        THEN 'se agotó el tiempo de espera del navegador'
      WHEN profile.diagnostic_code = 'browser_observation_error'
        THEN 'falló la observación del navegador'
      ELSE 'la medición no pudo completarse'
    END
  END
  FROM profile
  CROSS JOIN missing_metrics;
$function$;

REVOKE ALL ON FUNCTION public.ds_domain_v5_performance_profile_summary(jsonb, text) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ds_worker') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ds_domain_v5_performance_profile_summary(jsonb, text) TO ds_worker';
  END IF;
END;
$$;

DO $$
DECLARE
  function_definition text;
  updated_definition text;
BEGIN
  SELECT pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure)
  INTO function_definition;

  updated_definition := replace(
    function_definition,
    $old$      WHEN NEW.control_id = 'DS-PRIV-05' THEN CASE$old$,
    $new$      WHEN NEW.control_id = 'DS-QUAL-02'
        AND run_profile_version = 'domain-v5'
        AND (NEW.evidence_json ? 'mobileDiagnosticCode' OR NEW.evidence_json ? 'desktopDiagnosticCode') THEN
        (CASE
          WHEN NEW.status = 'fail'
            AND NEW.evidence_json->>'responseTimeMs' ~ '^(0|[1-9][0-9]{0,8})$'
            THEN 'Respuesta inicial: ' || (NEW.evidence_json->>'responseTimeMs')
              || ' ms; supera el umbral de 2.500 ms. '
          ELSE ''
        END)
        || 'Medición incompleta: '
        || concat_ws('; ',
          public.ds_domain_v5_performance_profile_summary(NEW.evidence_json, 'mobile'),
          public.ds_domain_v5_performance_profile_summary(NEW.evidence_json, 'desktop')
        )
        || '.'
      WHEN NEW.control_id = 'DS-PRIV-05' THEN CASE$new$
  );

  IF updated_definition = function_definition
    OR position('public.ds_domain_v5_performance_profile_summary(NEW.evidence_json, ''mobile'')' IN updated_definition) = 0
    OR position('Medición incompleta: ' IN updated_definition) = 0 THEN
    RAISE EXCEPTION 'domain_v5_performance_summary_contract_update_failed';
  END IF;

  EXECUTE updated_definition;
END;
$$;
