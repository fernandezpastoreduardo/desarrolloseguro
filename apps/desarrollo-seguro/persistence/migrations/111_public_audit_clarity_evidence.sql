-- Evidencia de los envíos abortados a Microsoft Clarity (dictamen 49 §4). Spec:
-- agentic-guidelines/desarrollo-seguro/public-audit-v2-session-replay-request-evidence.md, tramo 4.
-- El detalle llega ya cifrado (AES-256-GCM en el worker); la base no tiene la clave. Las tablas solo se usan mediante
-- las funciones de este script. Migración aditiva.

-- Resumen sin valores (hash, resultado, referencia): se conserva mientras exista el informe (dictamen 52).
CREATE TABLE public.ds_public_audit_clarity_evidence (
  evidence_ref uuid PRIMARY KEY,
  run_id uuid NOT NULL,
  -- Sin clave ajena: tiene su propio plazo y la purga de informes no depende de ella.
  report_id uuid NOT NULL,
  load_number smallint NOT NULL CHECK (load_number IN (1, 2)),
  sequence_number smallint NOT NULL CHECK (sequence_number BETWEEN 1 AND 3),
  observed_at timestamptz NOT NULL,
  body_sha256 text NOT NULL CHECK (body_sha256 ~ '^[0-9a-f]{64}$'),
  result text NOT NULL CHECK (result IN ('failed', 'not_evaluated')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, load_number, sequence_number)
);
CREATE INDEX ds_public_audit_clarity_evidence_report ON public.ds_public_audit_clarity_evidence (report_id);
CREATE INDEX ds_public_audit_clarity_evidence_created ON public.ds_public_audit_clarity_evidence (created_at);

-- Detalle cifrado: 90 días como máximo. Sus datos no entran en las copias de seguridad.
CREATE TABLE public.ds_public_audit_clarity_evidence_detail (
  evidence_ref uuid PRIMARY KEY
    REFERENCES public.ds_public_audit_clarity_evidence (evidence_ref) ON DELETE CASCADE,
  iv bytea NOT NULL CHECK (octet_length(iv) = 12),
  auth_tag bytea NOT NULL CHECK (octet_length(auth_tag) = 16),
  ciphertext bytea NOT NULL CHECK (octet_length(ciphertext) BETWEEN 1 AND 8192)
);

CREATE TABLE public.ds_public_audit_clarity_evidence_access (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  action text NOT NULL CHECK (action IN ('list', 'read', 'delete')),
  evidence_ref uuid NULL,
  report_id uuid NULL,
  found boolean NOT NULL,
  actor text NOT NULL CHECK (length(actor) BETWEEN 1 AND 128),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  database_user text NOT NULL DEFAULT session_user,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.ds_reject_clarity_evidence_access_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'public_audit_clarity_evidence_access_immutable';
END;
$$;

CREATE TRIGGER ds_public_audit_clarity_evidence_access_immutable
  BEFORE UPDATE OR DELETE ON public.ds_public_audit_clarity_evidence_access
  FOR EACH ROW EXECUTE FUNCTION public.ds_reject_clarity_evidence_access_mutation();

-- Guarda el registro de un informe recién publicado, en la misma transacción. Exige que el informe diga haber visto la
-- petición.
CREATE OR REPLACE FUNCTION public.ds_store_public_audit_clarity_evidence_v1(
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
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 6
    OR NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_reports AS reports
      WHERE reports.id = p_report_id AND reports.report_json->>'runId' = p_run_id::text
        AND reports.report_json ? 'clarityBeforeChoice'
    ) THEN
    RAISE EXCEPTION 'public_audit_clarity_evidence_invalid';
  END IF;

  INSERT INTO public.ds_public_audit_clarity_evidence
    (evidence_ref, run_id, report_id, load_number, sequence_number, observed_at, body_sha256, result)
  SELECT (r->>'evidenceRef')::uuid, p_run_id, p_report_id, (r->>'load')::smallint, (r->>'sequence')::smallint,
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

-- Lista sin detalle. Cada consulta queda registrada, también si no hay nada.
CREATE OR REPLACE FUNCTION public.ds_list_public_audit_clarity_evidence_v1(
  p_report_id uuid,
  p_actor text,
  p_reason text
) RETURNS TABLE (
  evidence_ref uuid, run_id uuid, load_number smallint, sequence_number smallint, observed_at text, body_sha256 text,
  result text, has_detail boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF p_report_id IS NULL THEN
    RAISE EXCEPTION 'public_audit_clarity_evidence_invalid';
  END IF;
  INSERT INTO public.ds_public_audit_clarity_evidence_access (action, report_id, found, actor, reason)
  VALUES ('list', p_report_id,
    EXISTS (SELECT 1 FROM public.ds_public_audit_clarity_evidence AS e WHERE e.report_id = p_report_id),
    p_actor, p_reason);
  RETURN QUERY
  SELECT e.evidence_ref, e.run_id, e.load_number, e.sequence_number,
    to_char(e.observed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), e.body_sha256, e.result,
    EXISTS (SELECT 1 FROM public.ds_public_audit_clarity_evidence_detail AS d WHERE d.evidence_ref = e.evidence_ref)
  FROM public.ds_public_audit_clarity_evidence AS e
  WHERE e.report_id = p_report_id
  ORDER BY e.load_number, e.sequence_number;
END;
$$;

-- Devuelve la fila cifrada. El acceso se registra antes de entregar nada, también si no hay detalle.
CREATE OR REPLACE FUNCTION public.ds_read_public_audit_clarity_evidence_v1(
  p_evidence_ref uuid,
  p_actor text,
  p_reason text
) RETURNS TABLE (
  run_id uuid, load_number smallint, sequence_number smallint, body_sha256 text, result text, iv text, auth_tag text,
  ciphertext text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF p_evidence_ref IS NULL THEN
    RAISE EXCEPTION 'public_audit_clarity_evidence_invalid';
  END IF;
  INSERT INTO public.ds_public_audit_clarity_evidence_access (action, evidence_ref, found, actor, reason)
  VALUES ('read', p_evidence_ref,
    EXISTS (SELECT 1 FROM public.ds_public_audit_clarity_evidence_detail AS d WHERE d.evidence_ref = p_evidence_ref),
    p_actor, p_reason);
  RETURN QUERY
  SELECT e.run_id, e.load_number, e.sequence_number, e.body_sha256, e.result, encode(d.iv, 'base64'),
    encode(d.auth_tag, 'base64'), encode(d.ciphertext, 'base64')
  FROM public.ds_public_audit_clarity_evidence AS e
  JOIN public.ds_public_audit_clarity_evidence_detail AS d ON d.evidence_ref = e.evidence_ref
  WHERE e.evidence_ref = p_evidence_ref;
END;
$$;

-- Borrado a petición (derecho de oposición): detalle y resumen. Una conservación activa lo impide.
CREATE OR REPLACE FUNCTION public.ds_delete_public_audit_clarity_evidence_v1(
  p_evidence_ref uuid,
  p_actor text,
  p_reason text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  target public.ds_public_audit_clarity_evidence%ROWTYPE;
BEGIN
  IF p_evidence_ref IS NULL THEN
    RAISE EXCEPTION 'public_audit_clarity_evidence_invalid';
  END IF;
  SELECT * INTO target FROM public.ds_public_audit_clarity_evidence AS e WHERE e.evidence_ref = p_evidence_ref FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.ds_public_audit_evidence_retention AS h
    WHERE h.run_id = target.run_id AND h.evidence_ref = p_evidence_ref AND h.hold_status = 'active'
  ) THEN
    RAISE EXCEPTION 'public_audit_clarity_evidence_held';
  END IF;
  INSERT INTO public.ds_public_audit_clarity_evidence_access (action, evidence_ref, report_id, found, actor, reason)
  VALUES ('delete', p_evidence_ref, target.report_id, target.evidence_ref IS NOT NULL, p_actor, p_reason);
  DELETE FROM public.ds_public_audit_clarity_evidence AS e WHERE e.evidence_ref = p_evidence_ref;
  RETURN FOUND;
END;
$$;

-- Detalle a los 90 días; el resumen, cuando además ya no existe su informe. Una conservación activa impide ambos
-- borrados. El corte no puede ser más reciente.
CREATE OR REPLACE FUNCTION public.ds_purge_public_audit_clarity_evidence(p_cutoff timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  detail_rows integer;
  summary_rows integer;
BEGIN
  IF p_cutoff IS NULL OR p_cutoff > now() - interval '90 days' THEN
    RAISE EXCEPTION 'public_audit_clarity_evidence_retention_window_not_reached';
  END IF;
  DELETE FROM public.ds_public_audit_clarity_evidence_detail AS d
  USING public.ds_public_audit_clarity_evidence AS e
  WHERE d.evidence_ref = e.evidence_ref AND e.created_at < p_cutoff
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_evidence_retention AS h
      WHERE h.run_id = e.run_id AND h.evidence_ref = e.evidence_ref AND h.hold_status = 'active'
    );
  GET DIAGNOSTICS detail_rows = ROW_COUNT;
  DELETE FROM public.ds_public_audit_clarity_evidence AS e
  WHERE NOT EXISTS (SELECT 1 FROM public.ds_public_audit_reports AS r WHERE r.id = e.report_id)
    AND NOT EXISTS (SELECT 1 FROM public.ds_public_audit_clarity_evidence_detail AS d WHERE d.evidence_ref = e.evidence_ref)
    AND NOT EXISTS (
      SELECT 1 FROM public.ds_public_audit_evidence_retention AS h
      WHERE h.run_id = e.run_id AND h.evidence_ref = e.evidence_ref AND h.hold_status = 'active'
    );
  GET DIAGNOSTICS summary_rows = ROW_COUNT;
  RETURN detail_rows + summary_rows;
END;
$$;

REVOKE ALL ON TABLE public.ds_public_audit_clarity_evidence FROM PUBLIC;
REVOKE ALL ON TABLE public.ds_public_audit_clarity_evidence_detail FROM PUBLIC;
REVOKE ALL ON TABLE public.ds_public_audit_clarity_evidence_access FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_reject_clarity_evidence_access_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_store_public_audit_clarity_evidence_v1(uuid, uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_list_public_audit_clarity_evidence_v1(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_clarity_evidence_v1(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_delete_public_audit_clarity_evidence_v1(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_purge_public_audit_clarity_evidence(timestamptz) FROM PUBLIC;
