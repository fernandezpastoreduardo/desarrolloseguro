-- R1 / dictámenes 34 (A1), 35 (1) y LH1 (6.b) y decisión del desarrollador (2026-12-24): tras 90 días el enlace solo
-- publica un resumen con huella, hasta 12 meses o hasta su sustitución. Con hold, el informe pasa a un expediente aparte.
-- Spec: agentic-guidelines/desarrollo-seguro/public-audit-report-retention-v1.md.
-- Repetible: CREATE TABLE IF NOT EXISTS, DROP ... IF EXISTS antes de crear, CREATE OR REPLACE.
-- Depende de 085, 086, 090, 092 y 095; no de 100 ni 101; sustituye la función de purga de la 106.

-- 1. El registro de evidencias sobrevive al informe: sus columnas report_id dejan de referenciarlo.
ALTER TABLE public.ds_public_audit_evidence_retention
  DROP CONSTRAINT IF EXISTS ds_public_audit_evidence_retention_report_id_fkey;
ALTER TABLE public.ds_public_audit_evidence_retention_events
  DROP CONSTRAINT IF EXISTS ds_public_audit_evidence_retention_events_report_id_fkey;

-- 2. Huella: serialización canónica propia `ds-canonical-json-v1` (no el texto jsonb de PostgreSQL).
-- Sin espacios; claves por orden de bytes UTF-8; números sin exponente ni ceros finales; cadenas como JSON.stringify.
CREATE OR REPLACE FUNCTION public.ds_canonical_json_v1(p_value jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
STRICT
AS $$
BEGIN
  CASE pg_catalog.jsonb_typeof(p_value)
    WHEN 'object' THEN
      RETURN '{' || COALESCE((
        SELECT pg_catalog.string_agg(
          pg_catalog.to_json(entry.key)::text || ':' || public.ds_canonical_json_v1(entry.value),
          ',' ORDER BY entry.key COLLATE "C")
        FROM pg_catalog.jsonb_each(p_value) AS entry), '') || '}';
    WHEN 'array' THEN
      RETURN '[' || COALESCE((
        SELECT pg_catalog.string_agg(public.ds_canonical_json_v1(item.value), ',' ORDER BY item.position)
        FROM pg_catalog.jsonb_array_elements(p_value) WITH ORDINALITY AS item(value, position)), '') || ']';
    WHEN 'number' THEN
      RETURN pg_catalog.trim_scale((p_value #>> '{}')::numeric)::text;
    WHEN 'string' THEN
      RETURN pg_catalog.to_json(p_value #>> '{}')::text;
    ELSE
      RETURN p_value::text;
  END CASE;
END;
$$;

-- 3. Resumen público con huella. No contiene report_json, URL, hallazgos, evidencias ni capturas.
CREATE TABLE IF NOT EXISTS public.ds_public_audit_report_summaries (
  report_id uuid PRIMARY KEY,
  hostname text NOT NULL,
  profile_version text NOT NULL,
  status text NOT NULL CHECK (status IN ('complete', 'incomplete')),
  completed_at timestamptz NOT NULL,
  summary_code text NOT NULL,
  score_value integer CHECK (score_value BETWEEN 0 AND 100),
  methodology text NOT NULL CHECK (methodology IN ('current', 'previous')),
  score_note text CHECK (score_note IN ('provisional', 'provisional_http')),
  report_sha256 text NOT NULL CHECK (report_sha256 ~ '^[0-9a-f]{64}$'),
  summarized_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ds_public_audit_report_summaries_hostname_idx
  ON public.ds_public_audit_report_summaries(hostname, completed_at);
REVOKE ALL ON public.ds_public_audit_report_summaries FROM PUBLIC, ds_read;

-- Expediente separado de un informe retenido (dictamen LH1 6.b): fuera de la API y sin permisos de ejecución.
CREATE TABLE IF NOT EXISTS public.ds_public_audit_report_hold_files (
  report_id uuid PRIMARY KEY,
  hostname text NOT NULL,
  completed_at timestamptz NOT NULL,
  report_json jsonb NOT NULL,
  run_json jsonb,
  capture_facts_json jsonb,
  report_sha256 text NOT NULL CHECK (report_sha256 ~ '^[0-9a-f]{64}$'),
  filed_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.ds_public_audit_report_hold_files FROM PUBLIC, ds_read;

CREATE OR REPLACE FUNCTION public.ds_reject_report_summary_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  -- Solo el propietario del esquema puede borrar (plazos de retención); ningún UPDATE.
  IF TG_OP = 'DELETE' AND current_user = pg_get_userbyid(
    (SELECT relowner FROM pg_class WHERE oid = TG_RELID)
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'public_audit_report_summary_immutable';
END;
$$;

DROP TRIGGER IF EXISTS ds_public_audit_report_summaries_immutable ON public.ds_public_audit_report_summaries;
CREATE TRIGGER ds_public_audit_report_summaries_immutable
  BEFORE UPDATE OR DELETE ON public.ds_public_audit_report_summaries
  FOR EACH ROW EXECUTE FUNCTION public.ds_reject_report_summary_mutation();
DROP TRIGGER IF EXISTS ds_public_audit_report_hold_files_immutable ON public.ds_public_audit_report_hold_files;
CREATE TRIGGER ds_public_audit_report_hold_files_immutable
  BEFORE UPDATE OR DELETE ON public.ds_public_audit_report_hold_files
  FOR EACH ROW EXECUTE FUNCTION public.ds_reject_report_summary_mutation();

-- 4. Qué resume un informe V2: lo que el propio informe mostraba. Fuente única para la purga y la lectura pública.
-- La regla de la nota provisional por HTTP (T1) es la de core/public-audit-provisional-http-note-v1.ts.
CREATE OR REPLACE VIEW public.ds_public_audit_report_summary_source AS
SELECT reports.id AS report_id, reports.hostname, reports.profile_version, reports.status, reports.completed_at,
  reports.report_json->>'summaryCode' AS summary_code,
  CASE
    WHEN http_note.applies THEN NULL
    WHEN reports.report_json ? 'scoreV3' THEN (reports.report_json#>>'{scoreV3,score}')::integer
    WHEN reports.report_json#>>'{score,state}' = 'scored'
      AND reports.report_json#>>'{coverage,essentialObservationStatus}' = 'complete'
      THEN (reports.report_json#>>'{score,value}')::integer
  END AS score_value,
  CASE WHEN reports.report_json ? 'scoreV3' THEN 'current' ELSE 'previous' END AS methodology,
  CASE
    WHEN http_note.applies THEN 'provisional_http'
    WHEN reports.report_json#>>'{scoreV3,score}' IS NOT NULL
      AND reports.report_json#>>'{scoreV3,provisional}' = 'true' THEN 'provisional'
  END AS score_note,
  encode(sha256(convert_to(public.ds_canonical_json_v1(reports.report_json), 'UTF8')), 'hex') AS report_sha256
FROM public.ds_public_audit_reports AS reports
CROSS JOIN LATERAL (
  SELECT reports.report_json#>>'{coverage,essentialObservationStatus}' IS DISTINCT FROM 'complete'
    AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(reports.report_json->'findings', '[]'::jsonb)) AS finding
      WHERE finding->>'findingCode' = 'https_redirect_missing' AND finding->>'status' = 'accredited'
        AND finding->>'severity' = 'grave'
    )
    AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(reports.report_json->'evidence', '[]'::jsonb)) AS evidence
      WHERE evidence->>'type' = 'transport_http_homepage' AND evidence->'statusCode' = '200'::jsonb
    ) AS applies
) AS http_note
WHERE reports.report_json->>'policyVersion' = 'public-audit-published-report-v2'
  AND reports.report_json->>'summaryCode' IN (
    'audit_complete', 'audit_incomplete', 'audit_failed', 'accredited_findings', 'confirmed_legal_violation'
  );
REVOKE ALL ON public.ds_public_audit_report_summary_source FROM PUBLIC, ds_read;

-- 5. Purga de 90 días. El valor devuelto cuenta informes, runs, checks y métricas (como antes).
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

  -- Resumen de los informes vencidos y no sustituidos, antes de borrar el detalle.
  INSERT INTO public.ds_public_audit_report_summaries
    (report_id, hostname, profile_version, status, completed_at, summary_code, score_value, methodology, score_note,
     report_sha256)
  SELECT source.report_id, source.hostname, source.profile_version, source.status, source.completed_at,
    source.summary_code, source.score_value, source.methodology, source.score_note, source.report_sha256
  FROM public.ds_public_audit_report_summary_source AS source
  WHERE source.completed_at < p_cutoff
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_reports AS newer
      WHERE newer.hostname = source.hostname AND newer.completed_at > source.completed_at
    )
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

  DELETE FROM public.ds_public_audit_reports WHERE completed_at < p_cutoff;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  -- Resumen público: fuera a los 12 meses o al ser sustituido, con hold o sin él.
  DELETE FROM public.ds_public_audit_report_summaries AS summaries
  WHERE summaries.completed_at < now() - interval '12 months'
    OR EXISTS (
      SELECT 1 FROM public.ds_public_audit_reports AS newer
      WHERE newer.hostname = summaries.hostname AND newer.completed_at > summaries.completed_at
    )
    OR EXISTS (
      SELECT 1 FROM public.ds_public_audit_report_summaries AS newer
      WHERE newer.hostname = summaries.hostname AND newer.completed_at > summaries.completed_at
    );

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

-- 6. Purga de inactividad (30 días, dominios on_demand): fichas, runs y trabajos como hasta ahora. Ya NO borra
-- ds_public_audit_reports: el enlace del informe sigue el régimen 90 días / 12 meses.
CREATE OR REPLACE FUNCTION public.ds_purge_inactive_public_reports(p_cutoff timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  deleted_rows integer;
  total_deleted integer := 0;
BEGIN
  IF p_cutoff > now() - interval '30 days' THEN
    RAISE EXCEPTION 'public_report_inactivity_window_not_reached';
  END IF;

  DROP TABLE IF EXISTS pg_temp.ds_inactive_public_report_candidates;
  CREATE TEMP TABLE ds_inactive_public_report_candidates(run_id uuid, job_id uuid)
    ON COMMIT DROP;

  INSERT INTO pg_temp.ds_inactive_public_report_candidates(run_id, job_id)
  SELECT reports.id, reports.job_id
  FROM public.ds_scan_runs AS reports
  INNER JOIN public.ds_domains AS domains ON domains.hostname = reports.hostname
  WHERE domains.enrollment = 'on_demand'
    AND reports.profile_version IN ('domain-v1', 'domain-v2', 'domain-v3')
    AND reports.completed_at < p_cutoff
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_beta_certifications AS certifications
      WHERE certifications.hostname = reports.hostname AND certifications.state = 'active'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_beta_certifications AS certifications
      WHERE certifications.certified_report_id = reports.id
    );

  DELETE FROM public.ds_scan_metrics AS metrics
  USING pg_temp.ds_inactive_public_report_candidates AS candidates
  WHERE metrics.run_id = candidates.run_id;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_check_results AS checks
  USING pg_temp.ds_inactive_public_report_candidates AS candidates
  WHERE checks.run_id = candidates.run_id;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_scan_runs AS reports
  USING pg_temp.ds_inactive_public_report_candidates AS candidates
  WHERE reports.id = candidates.run_id;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_scan_jobs AS jobs
  USING pg_temp.ds_inactive_public_report_candidates AS candidates
  WHERE jobs.id = candidates.job_id;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  RETURN total_deleted;
END;
$$;
REVOKE ALL ON FUNCTION public.ds_purge_inactive_public_reports(timestamptz) FROM PUBLIC;

-- 7. Lectura pública: la edad se evalúa al leer, haya corrido o no la purga diaria.
CREATE OR REPLACE FUNCTION public.ds_read_public_audit_report(p_report_id uuid)
RETURNS TABLE (
  report_id uuid, hostname text, profile_version text, status text,
  completed_at timestamptz, score_value integer, report_json jsonb,
  run_json jsonb, capture_facts_json jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT reports.id, reports.hostname, reports.profile_version, reports.status,
    reports.completed_at, reports.score_value, reports.report_json,
    reports.run_json, reports.capture_facts_json
  FROM public.ds_public_audit_reports AS reports
  INNER JOIN public.ds_domains AS domains ON domains.hostname = reports.hostname
  WHERE reports.id = p_report_id AND domains.opted_out_at IS NULL
    AND reports.completed_at >= now() - interval '90 days'
$$;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_report(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.ds_read_public_audit_v2_history(p_hostname text, p_limit integer)
RETURNS TABLE (
  report_id uuid, hostname text, profile_version text, status text,
  completed_at timestamptz, score_value integer, report_json jsonb,
  run_json jsonb, capture_facts_json jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF p_hostname IS NULL OR position('.' IN p_hostname) = 0
    OR p_hostname !~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$'
    OR length(p_hostname) > 253 THEN
    RAISE EXCEPTION 'invalid_public_audit_hostname';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 12 THEN
    RAISE EXCEPTION 'invalid_public_audit_history_limit';
  END IF;
  RETURN QUERY
    SELECT reports.id, reports.hostname, reports.profile_version, reports.status,
      reports.completed_at, reports.score_value, reports.report_json,
      reports.run_json, reports.capture_facts_json
    FROM public.ds_public_audit_reports AS reports
    INNER JOIN public.ds_domains AS domains ON domains.hostname = reports.hostname
    WHERE reports.hostname = p_hostname
      AND reports.profile_version = 'public-audit-v1'
      AND reports.report_json->>'policyVersion' = 'public-audit-published-report-v2'
      AND domains.opted_out_at IS NULL
      AND reports.completed_at >= now() - interval '90 days'
    ORDER BY reports.completed_at DESC
    LIMIT p_limit;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_read_public_audit_report_summary(p_report_id uuid)
RETURNS TABLE (
  report_id uuid, hostname text, status text, completed_at timestamptz, summary_code text,
  score_value integer, methodology text, score_note text, report_sha256 text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  WITH candidate AS (
    SELECT summaries.report_id, summaries.hostname, summaries.status, summaries.completed_at, summaries.summary_code,
      summaries.score_value, summaries.methodology, summaries.score_note, summaries.report_sha256
    FROM public.ds_public_audit_report_summaries AS summaries
    WHERE summaries.report_id = p_report_id
    UNION ALL
    -- Informe vencido que la purga diaria aún no ha retirado: mismo resumen, calculado al leer.
    SELECT source.report_id, source.hostname, source.status, source.completed_at, source.summary_code,
      source.score_value, source.methodology, source.score_note, source.report_sha256
    FROM public.ds_public_audit_report_summary_source AS source
    WHERE source.report_id = p_report_id AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_report_summaries AS stored WHERE stored.report_id = p_report_id
    )
  )
  SELECT candidate.*
  FROM candidate
  INNER JOIN public.ds_domains AS domains ON domains.hostname = candidate.hostname
  WHERE domains.opted_out_at IS NULL
    AND candidate.completed_at < now() - interval '90 days'
    AND candidate.completed_at >= now() - interval '12 months'
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_reports AS newer
      WHERE newer.hostname = candidate.hostname AND newer.completed_at > candidate.completed_at
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_report_summaries AS newer
      WHERE newer.hostname = candidate.hostname AND newer.completed_at > candidate.completed_at
    )
$$;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_report_summary(uuid) FROM PUBLIC;
