-- Dictamen 53, puntos 1, 2 y 21. Spec: agentic-guidelines/desarrollo-seguro/public-audit-report-retention-v1.md.

-- Punto 21: las métricas técnicas internas, que no forman parte de la evidencia publicada, se eliminan a los 30 días de
-- la última actividad del análisis, en todos los perfiles. El análisis y su informe siguen.
CREATE OR REPLACE FUNCTION public.ds_purge_scan_technical_metrics(p_cutoff timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  deleted_rows integer;
BEGIN
  IF p_cutoff IS NULL OR p_cutoff > now() - interval '30 days' THEN
    RAISE EXCEPTION 'technical_metrics_retention_window_not_reached';
  END IF;
  DELETE FROM public.ds_scan_metrics AS metrics
  USING public.ds_scan_runs AS runs
  WHERE metrics.run_id = runs.id AND runs.completed_at < p_cutoff;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  RETURN deleted_rows;
END;
$$;

-- Punto 2: cinco años como máximo desde el cierre. El historial de rectificaciones, cinco años desde cada anotación.
-- Ninguno se borra mientras exista el informe o su resumen (la marca acompaña a lo que se publica) ni mientras una
-- conservación siga abierta o se haya cerrado hace menos de cinco años.
CREATE OR REPLACE FUNCTION public.ds_purge_expired_custody_records(p_cutoff timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  deleted_rows integer;
  total_deleted integer := 0;
BEGIN
  IF p_cutoff IS NULL OR p_cutoff > now() - interval '5 years' THEN
    RAISE EXCEPTION 'custody_retention_window_not_reached';
  END IF;
  DELETE FROM public.ds_public_audit_report_rectifications AS rectification
  WHERE rectification.annotated_at < p_cutoff
    AND NOT EXISTS (SELECT 1 FROM public.ds_public_audit_reports WHERE id = rectification.report_id)
    AND NOT EXISTS (SELECT 1 FROM public.ds_public_audit_report_summaries WHERE report_id = rectification.report_id)
    AND NOT EXISTS (SELECT 1 FROM public.ds_public_audit_report_hold_files WHERE report_id = rectification.report_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_evidence_retention AS custody
      WHERE custody.report_id = rectification.report_id
        AND (custody.hold_status = 'active' OR custody.hold_lifted_at >= p_cutoff));
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  total_deleted := total_deleted + deleted_rows;

  DELETE FROM public.ds_public_audit_evidence_retention AS custody
  WHERE custody.hold_status = 'lifted' AND custody.hold_lifted_at < p_cutoff
    AND NOT EXISTS (SELECT 1 FROM public.ds_public_audit_reports WHERE id = custody.report_id)
    AND NOT EXISTS (SELECT 1 FROM public.ds_public_audit_report_summaries WHERE report_id = custody.report_id);
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  RETURN total_deleted + deleted_rows;
END;
$$;

-- Punto 2: revisión periódica de cada conservación abierta. Intervalo operativo: un año desde que se abrió o desde la
-- última revisión anotada.
CREATE TABLE IF NOT EXISTS public.ds_public_audit_hold_reviews (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_id uuid NOT NULL,
  evidence_ref uuid NOT NULL,
  reviewer text NOT NULL CHECK (reviewer ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  reviewed_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.ds_public_audit_hold_reviews FROM PUBLIC, ds_read;

CREATE OR REPLACE FUNCTION public.ds_record_public_audit_hold_review_v1(p_run_id uuid, p_evidence_ref uuid, p_reviewer text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.ds_public_audit_evidence_retention
    WHERE run_id = p_run_id AND evidence_ref = p_evidence_ref AND hold_status = 'active'
  ) THEN
    RAISE EXCEPTION 'public_audit_evidence_hold_not_active';
  END IF;
  INSERT INTO public.ds_public_audit_hold_reviews(run_id, evidence_ref, reviewer)
  VALUES (p_run_id, p_evidence_ref, p_reviewer);
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_count_public_audit_holds_due_review(p_as_of timestamptz)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT count(*)::integer
  FROM public.ds_public_audit_evidence_retention AS custody
  WHERE custody.hold_status = 'active'
    AND GREATEST(custody.hold_placed_at, COALESCE((
      SELECT max(review.reviewed_at) FROM public.ds_public_audit_hold_reviews AS review
      WHERE review.run_id = custody.run_id AND review.evidence_ref = custody.evidence_ref
    ), custody.hold_placed_at)) < p_as_of - interval '1 year';
$$;

-- Punto 1: un informe deja de ser el vigente cuando se publica una versión posterior del mismo dominio.
CREATE OR REPLACE FUNCTION public.ds_public_audit_report_superseded(p_report_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  WITH published AS (
    SELECT id AS report_id, hostname, completed_at FROM public.ds_public_audit_reports
    WHERE report_json->>'policyVersion' = 'public-audit-published-report-v2'
    UNION ALL
    SELECT report_id, hostname, completed_at FROM public.ds_public_audit_report_summaries
  )
  SELECT EXISTS (
    SELECT 1 FROM published AS target
    JOIN published AS later ON later.hostname = target.hostname AND later.completed_at > target.completed_at
    WHERE target.report_id = p_report_id
  );
$$;

REVOKE ALL ON FUNCTION public.ds_purge_scan_technical_metrics(timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_purge_expired_custody_records(timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_record_public_audit_hold_review_v1(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_count_public_audit_holds_due_review(timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_public_audit_report_superseded(uuid) FROM PUBLIC;
