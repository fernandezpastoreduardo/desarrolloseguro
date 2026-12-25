-- Evidencia de P6 y P7 (comunicaciones anteriores a la elección) en las tablas de la migración 111: sin evidencia guardada
-- no se resta. Mismo acceso, registro de consultas, plazos y borrado. Migración aditiva.

ALTER TABLE public.ds_public_audit_clarity_evidence
  ADD COLUMN control text NOT NULL DEFAULT 'P5' CHECK (control IN ('P5', 'P6', 'P7'));

-- La unicidad pasa a incluir el control.
DO $$
DECLARE
  previous text;
BEGIN
  SELECT conname INTO STRICT previous FROM pg_catalog.pg_constraint
  WHERE conrelid = 'public.ds_public_audit_clarity_evidence'::regclass AND contype = 'u';
  EXECUTE format('ALTER TABLE public.ds_public_audit_clarity_evidence DROP CONSTRAINT %I', previous);
END;
$$;
ALTER TABLE public.ds_public_audit_clarity_evidence
  ADD CONSTRAINT ds_public_audit_clarity_evidence_row_key UNIQUE (run_id, control, load_number, sequence_number);

CREATE OR REPLACE FUNCTION public.ds_store_public_audit_before_choice_evidence_v1(
  p_report_id uuid,
  p_run_id uuid,
  p_rows jsonb
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  stored integer;
BEGIN
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 10
    OR NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_reports AS reports
      WHERE reports.id = p_report_id AND reports.report_json->>'runId' = p_run_id::text
        AND (reports.report_json ? 'clarityBeforeChoice' OR reports.report_json ? 'beforeChoiceConnections')
    ) THEN
    RAISE EXCEPTION 'public_audit_clarity_evidence_invalid';
  END IF;

  INSERT INTO public.ds_public_audit_clarity_evidence
    (evidence_ref, run_id, report_id, control, load_number, sequence_number, observed_at, body_sha256, result)
  SELECT (r->>'evidenceRef')::uuid, p_run_id, p_report_id, COALESCE(r->>'control', 'P5'), (r->>'load')::smallint,
    (r->>'sequence')::smallint + CASE WHEN r ? 'control' THEN 1 ELSE 0 END,
    (r->>'observedAt')::timestamptz, r->>'bodySha256', r->>'result'
  FROM jsonb_array_elements(p_rows) AS r;
  GET DIAGNOSTICS stored = ROW_COUNT;

  INSERT INTO public.ds_public_audit_clarity_evidence_detail (evidence_ref, iv, auth_tag, ciphertext)
  SELECT (r->>'evidenceRef')::uuid, decode(r->>'iv', 'base64'), decode(r->>'authTag', 'base64'),
    decode(r->>'ciphertext', 'base64')
  FROM jsonb_array_elements(p_rows) AS r;
  RETURN stored;
END;
$$;

REVOKE ALL ON FUNCTION public.ds_store_public_audit_before_choice_evidence_v1(uuid, uuid, jsonb) FROM PUBLIC;
