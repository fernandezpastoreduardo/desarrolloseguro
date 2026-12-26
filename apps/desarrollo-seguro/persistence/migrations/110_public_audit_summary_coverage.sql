-- R1 / decisión del coordinador (2026-12-24) sobre dictámenes 34 (A1), 35 (1) y 36 (6.b).
-- A los 90 días la purga elimina solo la EVIDENCIA (informe completo). El resumen (identificador, hostname, fecha,
-- resultado, versión de reglas y huella) se conserva en la tabla interna, sin acceso de ningún rol de ejecución.
-- La API pública lo muestra solo entre 90 días y 12 meses, si no está sustituido: lo decide ds_read_public_audit_report_summary (106).
-- Cambios respecto de 107:
--   1. Todo informe vencido genera resumen, también los policy v1 y los de código de resumen no estándar (antes se borraban sin resumen).
--   2. summary_code pasa a admitir NULL: informe sin código; no se inventa un valor.
--   3. La purga ya no borra resúmenes a los 12 meses ni al ser sustituidos: quedan en la tabla interna.
--   4. El registro interno se borra como máximo 5 años después de dejar de estar expuesto (dictamen 53, punto 3): con la
--      ventana pública de 12 meses completa, 6 años desde la publicación; antes si fue sustituido o excluido.
--      Un resumen con hold activo sobre su informe no se borra. Constante única: ds_internal_summary_retention().
-- Repetible: CREATE OR REPLACE y DROP NOT NULL son idempotentes. No reescribe 085 ni 107.
-- Depende de 107. Lista en run-migrations.ts.

ALTER TABLE public.ds_public_audit_report_summaries
  ALTER COLUMN summary_code DROP NOT NULL;

-- Constante única del plazo interno del resumen, contado desde el fin de la ventana pública de 12 meses.
-- Para cambiar el plazo, cambiar solo este valor (y su nota en la spec y en textos-a-comprobar-por-el-abogado.md).
CREATE OR REPLACE FUNCTION public.ds_internal_summary_retention()
RETURNS interval
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT interval '5 years'
$$;
REVOKE ALL ON FUNCTION public.ds_internal_summary_retention() FROM PUBLIC;

-- 1. Fuente del resumen: sin filtro de política ni de código (antes solo v2 con cinco códigos). La cifra es la que mostraba
-- el informe, con la misma precedencia que la web: nota única de las rúbricas V4 y V5 (`score`), bloque `scoreV4`, `scoreV3` y `score`.
-- El aviso por HTTP sin cifrar no existe con nota única (public-audit-provisional-http-note-v1).
CREATE OR REPLACE VIEW public.ds_public_audit_report_summary_source AS
SELECT reports.id AS report_id, reports.hostname, reports.profile_version, reports.status, reports.completed_at,
  reports.report_json->>'summaryCode' AS summary_code,
  CASE
    WHEN http_note.applies THEN NULL
    WHEN shown.block IS NOT NULL THEN (reports.report_json#>>(shown.block || shown.figure))::integer
    WHEN reports.report_json#>>'{score,state}' = 'scored'
      AND reports.report_json#>>'{coverage,essentialObservationStatus}' = 'complete'
      THEN (reports.report_json#>>'{score,value}')::integer
  END AS score_value,
  CASE WHEN shown.block IS NOT NULL OR reports.report_json->>'rubricVersion' = 'public-audit-rubric-v3'
    THEN 'current' ELSE 'previous' END AS methodology,
  CASE
    WHEN http_note.applies THEN 'provisional_http'
    WHEN reports.report_json#>>(shown.block || shown.figure) IS NOT NULL
      AND reports.report_json#>>(shown.block || '{provisional}'::text[]) = 'true' THEN 'provisional'
  END AS score_note,
  encode(sha256(convert_to(public.ds_canonical_json_v1(reports.report_json), 'UTF8')), 'hex') AS report_sha256
FROM public.ds_public_audit_reports AS reports
-- Bloque que lleva la cifra publicada (NULL: ninguno, informe anterior) y clave de la cifra dentro de él.
CROSS JOIN LATERAL (
  SELECT
    CASE
      WHEN reports.report_json->>'rubricVersion' IN ('public-audit-rubric-v4', 'public-audit-rubric-v5') THEN '{score}'::text[]
      WHEN reports.report_json ? 'scoreV4' THEN '{scoreV4}'::text[]
      WHEN reports.report_json ? 'scoreV3' THEN '{scoreV3}'::text[]
    END AS block,
    CASE WHEN reports.report_json->>'rubricVersion' IN ('public-audit-rubric-v4', 'public-audit-rubric-v5') THEN '{value}'::text[]
      ELSE '{score}'::text[] END AS figure
) AS shown
CROSS JOIN LATERAL (
  SELECT shown.block IS DISTINCT FROM '{score}'::text[] AND shown.block IS DISTINCT FROM '{scoreV4}'::text[]
    AND reports.report_json#>>'{coverage,essentialObservationStatus}' IS DISTINCT FROM 'complete'
    AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(reports.report_json->'findings', '[]'::jsonb)) AS finding
      WHERE finding->>'findingCode' = 'https_redirect_missing' AND finding->>'status' = 'accredited'
        AND finding->>'severity' = 'grave'
    )
    AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(reports.report_json->'evidence', '[]'::jsonb)) AS evidence
      WHERE evidence->>'type' = 'transport_http_homepage' AND evidence->'statusCode' = '200'::jsonb
    ) AS applies
) AS http_note;
REVOKE ALL ON public.ds_public_audit_report_summary_source FROM PUBLIC, ds_read;

-- Versión de reglas con la que se calculó la cifra conservada.
ALTER TABLE public.ds_public_audit_report_summaries
  ADD COLUMN IF NOT EXISTS rubric_version text;

-- 2. Purga de 90 días: resume todo lo vencido, con hold o sin él, y después borra la evidencia.
CREATE OR REPLACE FUNCTION public.ds_purge_expired_reports(p_cutoff timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  deleted_rows integer;
  total_deleted integer := 0;
BEGIN
  IF p_cutoff > now() - interval '90 days' THEN
    RAISE EXCEPTION 'report_retention_window_not_reached';
  END IF;

  DELETE FROM public.ds_scan_metrics AS metrics
  USING public.ds_scan_runs AS runs
  WHERE metrics.run_id = runs.id AND runs.completed_at < p_cutoff;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_check_results AS checks
  USING public.ds_scan_runs AS runs
  WHERE checks.run_id = runs.id AND runs.completed_at < p_cutoff;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_scan_runs WHERE completed_at < p_cutoff;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  -- Resumen de todo informe vencido, antes de borrar su evidencia. Sin filtro de sustitución: el resumen queda interno.
  INSERT INTO public.ds_public_audit_report_summaries
    (report_id, hostname, profile_version, status, completed_at, summary_code, score_value, methodology, score_note,
     report_sha256, rubric_version)
  SELECT source.report_id, source.hostname, source.profile_version, source.status, source.completed_at,
    source.summary_code, source.score_value, source.methodology, source.score_note, source.report_sha256,
    COALESCE(reports.report_json#>>'{scoreV4,rubricVersion}', reports.report_json->>'rubricVersion')
  FROM public.ds_public_audit_report_summary_source AS source
  INNER JOIN public.ds_public_audit_reports AS reports ON reports.id = source.report_id
  WHERE source.completed_at < p_cutoff
  ON CONFLICT (report_id) DO NOTHING;

  -- Con hold activo, la parte afectada va a su expediente; nunca queda como informe ordinario.
  INSERT INTO public.ds_public_audit_report_hold_files
    (report_id, hostname, completed_at, report_json, run_json, capture_facts_json, report_sha256)
  SELECT reports.id, reports.hostname, reports.completed_at, reports.report_json, reports.run_json,
    reports.capture_facts_json,
    encode(sha256(convert_to(public.ds_canonical_json_v1(reports.report_json), 'UTF8')), 'hex')
  FROM public.ds_public_audit_reports AS reports
  WHERE reports.completed_at < p_cutoff
    AND EXISTS (
      SELECT 1 FROM public.ds_public_audit_evidence_retention AS retention
      WHERE retention.report_id = reports.id AND retention.hold_status = 'active'
    )
  ON CONFLICT (report_id) DO NOTHING;

  -- Evidencia: el informe completo sale a los 90 días. El resumen ya está guardado arriba.
  DELETE FROM public.ds_public_audit_reports WHERE completed_at < p_cutoff;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  -- Registro interno: fuera 5 años después de la ventana pública de 12 meses. Con hold activo, no se borra.
  -- Deja de estar expuesto a los 12 meses; si está sustituido, como tarde a los 90 días; si el dominio se excluyó, entonces.
  DELETE FROM public.ds_public_audit_report_summaries AS summaries
  WHERE (
      summaries.completed_at < now() - interval '12 months' - public.ds_internal_summary_retention()
      OR summaries.completed_at < now() - interval '90 days' - public.ds_internal_summary_retention()
        AND (
          EXISTS (SELECT 1 FROM public.ds_public_audit_reports AS newer
            WHERE newer.hostname = summaries.hostname AND newer.completed_at > summaries.completed_at)
          OR EXISTS (SELECT 1 FROM public.ds_public_audit_report_summaries AS newer
            WHERE newer.hostname = summaries.hostname AND newer.completed_at > summaries.completed_at)
        )
      OR EXISTS (SELECT 1 FROM public.ds_domains AS domains
        WHERE domains.hostname = summaries.hostname
          AND domains.opted_out_at < now() - public.ds_internal_summary_retention())
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_evidence_retention AS retention
      WHERE retention.report_id = summaries.report_id AND retention.hold_status = 'active'
    );
  -- Sus filas no entran en el valor devuelto (que sigue contando informes, runs, checks y métricas).

  -- El expediente dura lo que dure el hold.
  DELETE FROM public.ds_public_audit_report_hold_files AS files
  WHERE NOT EXISTS (
    SELECT 1 FROM public.ds_public_audit_evidence_retention AS retention
    WHERE retention.report_id = files.report_id AND retention.hold_status = 'active'
  );
  RETURN total_deleted;
END;
$$;
REVOKE ALL ON FUNCTION public.ds_purge_expired_reports(timestamptz) FROM PUBLIC;

-- 3. Marcas de rectificación (109): la vista de resumen muestra la nota, así que la marca se lee mientras exista el informe
-- o su resumen. Misma firma y privilegios que en la 109.
CREATE OR REPLACE FUNCTION public.ds_read_public_audit_report_rectifications_v1(p_report_id uuid)
RETURNS TABLE (reviewed_at timestamptz, element_kind text, finding_code text, site_change boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  WITH subject AS (
    SELECT reports.id, reports.hostname FROM public.ds_public_audit_reports AS reports WHERE reports.id = p_report_id
    UNION
    SELECT summaries.report_id, summaries.hostname FROM public.ds_public_audit_report_summaries AS summaries
    WHERE summaries.report_id = p_report_id
  )
  SELECT DISTINCT marks.reviewed_at,
    CASE WHEN marks.reason = 'site_change' THEN NULL ELSE marks.element_kind END,
    CASE WHEN marks.reason = 'site_change' THEN NULL ELSE marks.finding_code END,
    marks.reason = 'site_change'
  FROM public.ds_public_audit_report_rectifications AS marks
  INNER JOIN subject ON subject.id = marks.report_id
  INNER JOIN public.ds_domains AS domains ON domains.hostname = subject.hostname
  WHERE marks.report_id = p_report_id AND domains.opted_out_at IS NULL
  ORDER BY 1, 2, 3, 4
$$;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_report_rectifications_v1(uuid) FROM PUBLIC, ds_read;
