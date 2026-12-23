-- Registro de retención por evidencia (LV5). Spec:
-- agentic-guidelines/desarrollo-seguro/public-audit-evidence-retention-v1.md («Registro de retención por evidencia»).
-- La tabla sustituye al fichero retention.json. Solo se escribe mediante las funciones auditadas de este script.

CREATE TABLE public.ds_public_audit_evidence_retention (
  run_id uuid NOT NULL,
  evidence_ref uuid NOT NULL,
  report_id uuid NULL REFERENCES public.ds_public_audit_reports(id),
  clase text NULL CHECK (clase IN ('candidato_publicado', 'acreditado_publicado')),
  published_at timestamptz NULL,
  withdrawn_at timestamptz NULL,
  hold_status text NULL CHECK (hold_status IN ('active', 'lifted')),
  hold_placed_at timestamptz NULL,
  hold_lifted_at timestamptz NULL,
  hold_reason text NULL CHECK (hold_reason IS NULL OR length(hold_reason) BETWEEN 1 AND 500),
  hold_legal_review_date date NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (run_id, evidence_ref),
  CHECK ((report_id IS NULL) = (clase IS NULL)),
  CHECK ((report_id IS NULL) = (published_at IS NULL)),
  CHECK (withdrawn_at IS NULL OR report_id IS NOT NULL),
  CHECK (withdrawn_at IS NULL OR withdrawn_at >= published_at),
  CHECK ((hold_status IS NULL) = (hold_placed_at IS NULL)),
  CHECK (hold_lifted_at IS NULL OR hold_status = 'lifted'),
  CHECK (
    (hold_status = 'lifted') = (
      hold_lifted_at IS NOT NULL AND hold_reason IS NOT NULL AND hold_legal_review_date IS NOT NULL
    )
  ),
  CHECK (report_id IS NOT NULL OR hold_status IS NOT NULL)
);

CREATE TABLE public.ds_public_audit_evidence_retention_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_id uuid NOT NULL,
  evidence_ref uuid NOT NULL,
  report_id uuid NULL REFERENCES public.ds_public_audit_reports(id),
  event_type text NOT NULL CHECK (event_type IN ('published', 'withdrawn', 'hold_placed', 'hold_lifted')),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.ds_reject_evidence_retention_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'public_audit_evidence_retention_event_immutable';
END;
$$;

CREATE TRIGGER ds_public_audit_evidence_retention_events_immutable
  BEFORE UPDATE OR DELETE ON public.ds_public_audit_evidence_retention_events
  FOR EACH ROW EXECUTE FUNCTION public.ds_reject_evidence_retention_event_mutation();

-- Publica la lista de evidencias de un informe recién publicado. Debe ejecutarse en la misma transacción que
-- ds_publish_public_audit_report_v2_under_lease. La clase se deriva del informe, no la elige el llamante:
-- acreditado_publicado si la evidencia la cita un hallazgo con status 'accredited'; candidato_publicado si
-- la cita cualquier otro elemento del informe; rechazo si no la cita nada.
CREATE OR REPLACE FUNCTION public.ds_record_public_audit_evidence_publication_v1(
  p_report_id uuid,
  p_evidence_refs uuid[]
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  report jsonb;
  report_run_id uuid;
  ref uuid;
  cited_text text[];
  accredited_text text[];
  ref_is_accredited boolean;
  ref_is_cited boolean;
  inserted integer := 0;
  existing public.ds_public_audit_evidence_retention%ROWTYPE;
  report_time timestamptz;
BEGIN
  IF p_report_id IS NULL OR p_evidence_refs IS NULL
    OR cardinality(p_evidence_refs) <> (SELECT count(DISTINCT x) FROM unnest(p_evidence_refs) AS x) THEN
    RAISE EXCEPTION 'public_audit_evidence_publication_invalid';
  END IF;
  IF cardinality(p_evidence_refs) = 0 THEN
    RETURN 0;
  END IF;

  SELECT reports.report_json, (reports.report_json->>'runId')::uuid, reports.completed_at
    INTO report, report_run_id, report_time
  FROM public.ds_public_audit_reports AS reports
  WHERE reports.id = p_report_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'public_audit_evidence_report_missing';
  END IF;
  -- El informe debe estar enlazado a un trabajo ya terminado: la publicación de esta misma transacción.
  IF NOT EXISTS (
    SELECT 1 FROM public.ds_public_audit_jobs AS jobs
    WHERE jobs.report_id = p_report_id AND jobs.state IN ('complete', 'incomplete')
  ) THEN
    RAISE EXCEPTION 'public_audit_evidence_report_unlinked';
  END IF;

  -- Referencias citadas en el informe: evidenceRef/evidenceRefs de cualquier parte salvo el propio catálogo
  -- `evidence`, que las define y no es una cita.
  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO cited_text FROM (
    SELECT jsonb_path_query(report - 'evidence', 'strict $.**.evidenceRef') #>> '{}' AS x
    UNION
    SELECT jsonb_path_query(report - 'evidence', 'strict $.**.evidenceRefs[*]') #>> '{}'
  ) AS cited;
  -- Referencias citadas por un hallazgo acreditado.
  SELECT coalesce(array_agg(DISTINCT ref_value), '{}') INTO accredited_text FROM (
    SELECT jsonb_path_query(finding, 'strict $.evidenceRefs[*]') #>> '{}' AS ref_value
    FROM jsonb_path_query(report, 'strict $.findings[*] ? (@.status == "accredited")') AS finding
  ) AS accredited;

  FOREACH ref IN ARRAY p_evidence_refs LOOP
    ref_is_cited := ref::text = ANY (cited_text);
    IF NOT ref_is_cited THEN
      RAISE EXCEPTION 'public_audit_evidence_not_cited';
    END IF;
    ref_is_accredited := ref::text = ANY (accredited_text);

    SELECT * INTO existing FROM public.ds_public_audit_evidence_retention
    WHERE run_id = report_run_id AND evidence_ref = ref FOR UPDATE;
    IF FOUND AND existing.report_id IS NOT NULL THEN
      RAISE EXCEPTION 'public_audit_evidence_already_published';
    END IF;

    INSERT INTO public.ds_public_audit_evidence_retention AS retention
      (run_id, evidence_ref, report_id, clase, published_at)
    VALUES (
      report_run_id, ref, p_report_id,
      CASE WHEN ref_is_accredited THEN 'acreditado_publicado' ELSE 'candidato_publicado' END,
      report_time
    )
    ON CONFLICT (run_id, evidence_ref) DO UPDATE
      SET report_id = EXCLUDED.report_id,
          clase = EXCLUDED.clase,
          published_at = EXCLUDED.published_at;

    INSERT INTO public.ds_public_audit_evidence_retention_events
      (run_id, evidence_ref, report_id, event_type)
    VALUES (report_run_id, ref, p_report_id, 'published');
    inserted := inserted + 1;
  END LOOP;
  RETURN inserted;
END;
$$;

-- Marca una evidencia publicada como retirada. El informe no se modifica. Usa el instante del servidor.
CREATE OR REPLACE FUNCTION public.ds_withdraw_public_audit_evidence_v1(
  p_run_id uuid,
  p_evidence_ref uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  existing public.ds_public_audit_evidence_retention%ROWTYPE;
BEGIN
  IF p_run_id IS NULL OR p_evidence_ref IS NULL THEN
    RAISE EXCEPTION 'public_audit_evidence_retention_invalid';
  END IF;
  SELECT * INTO existing FROM public.ds_public_audit_evidence_retention
  WHERE run_id = p_run_id AND evidence_ref = p_evidence_ref FOR UPDATE;
  IF NOT FOUND OR existing.report_id IS NULL THEN
    RAISE EXCEPTION 'public_audit_evidence_not_published';
  END IF;
  IF existing.withdrawn_at IS NOT NULL THEN
    RAISE EXCEPTION 'public_audit_evidence_already_withdrawn';
  END IF;

  UPDATE public.ds_public_audit_evidence_retention
  SET withdrawn_at = GREATEST(now(), existing.published_at)
  WHERE run_id = p_run_id AND evidence_ref = p_evidence_ref;

  INSERT INTO public.ds_public_audit_evidence_retention_events
    (run_id, evidence_ref, report_id, event_type)
  VALUES (p_run_id, p_evidence_ref, existing.report_id, 'withdrawn');
END;
$$;

-- Coloca una conservación excepcional. Crea la fila si la evidencia aún no está publicada.
CREATE OR REPLACE FUNCTION public.ds_place_public_audit_evidence_hold_v1(
  p_run_id uuid,
  p_evidence_ref uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  existing public.ds_public_audit_evidence_retention%ROWTYPE;
BEGIN
  IF p_run_id IS NULL OR p_evidence_ref IS NULL THEN
    RAISE EXCEPTION 'public_audit_evidence_retention_invalid';
  END IF;
  SELECT * INTO existing FROM public.ds_public_audit_evidence_retention
  WHERE run_id = p_run_id AND evidence_ref = p_evidence_ref FOR UPDATE;
  IF FOUND AND existing.hold_status IS NOT NULL THEN
    RAISE EXCEPTION 'public_audit_evidence_hold_already_recorded';
  END IF;

  INSERT INTO public.ds_public_audit_evidence_retention AS retention (run_id, evidence_ref, hold_status, hold_placed_at)
  VALUES (p_run_id, p_evidence_ref, 'active', now())
  ON CONFLICT (run_id, evidence_ref) DO UPDATE
    SET hold_status = 'active', hold_placed_at = EXCLUDED.hold_placed_at;

  INSERT INTO public.ds_public_audit_evidence_retention_events
    (run_id, evidence_ref, report_id, event_type)
  VALUES (p_run_id, p_evidence_ref, existing.report_id, 'hold_placed');
END;
$$;

-- Levanta una conservación activa con motivo y fecha de revisión jurídica.
CREATE OR REPLACE FUNCTION public.ds_lift_public_audit_evidence_hold_v1(
  p_run_id uuid,
  p_evidence_ref uuid,
  p_reason text,
  p_legal_review_date date
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  existing public.ds_public_audit_evidence_retention%ROWTYPE;
BEGIN
  IF p_run_id IS NULL OR p_evidence_ref IS NULL OR p_legal_review_date IS NULL
    OR p_reason IS NULL OR length(p_reason) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'public_audit_evidence_retention_invalid';
  END IF;
  SELECT * INTO existing FROM public.ds_public_audit_evidence_retention
  WHERE run_id = p_run_id AND evidence_ref = p_evidence_ref FOR UPDATE;
  IF NOT FOUND OR existing.hold_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'public_audit_evidence_hold_not_active';
  END IF;

  UPDATE public.ds_public_audit_evidence_retention
  SET hold_status = 'lifted',
      hold_lifted_at = GREATEST(now(), existing.hold_placed_at),
      hold_reason = p_reason,
      hold_legal_review_date = p_legal_review_date
  WHERE run_id = p_run_id AND evidence_ref = p_evidence_ref;

  INSERT INTO public.ds_public_audit_evidence_retention_events
    (run_id, evidence_ref, report_id, event_type)
  VALUES (p_run_id, p_evidence_ref, existing.report_id, 'hold_lifted');
END;
$$;

-- Lectura para el purgado. Devuelve cero o una fila. Instantes en UTC ISO-8601 con milisegundos; fechas en AAAA-MM-DD.
CREATE OR REPLACE FUNCTION public.ds_read_public_audit_evidence_retention_v1(
  p_run_id uuid,
  p_evidence_ref uuid
) RETURNS TABLE (
  run_id uuid, evidence_ref uuid, report_id uuid, clase text, published_at text,
  withdrawn_at text, hold_status text, hold_placed_at text, hold_lifted_at text,
  hold_reason text, hold_legal_review_date text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT retention.run_id, retention.evidence_ref, retention.report_id, retention.clase,
    to_char(retention.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    to_char(retention.withdrawn_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    retention.hold_status,
    to_char(retention.hold_placed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    to_char(retention.hold_lifted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    retention.hold_reason,
    to_char(retention.hold_legal_review_date, 'YYYY-MM-DD')
  FROM public.ds_public_audit_evidence_retention AS retention
  WHERE retention.run_id = p_run_id AND retention.evidence_ref = p_evidence_ref
$$;

REVOKE ALL ON TABLE public.ds_public_audit_evidence_retention FROM PUBLIC;
REVOKE ALL ON TABLE public.ds_public_audit_evidence_retention_events FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_reject_evidence_retention_event_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_record_public_audit_evidence_publication_v1(uuid, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_withdraw_public_audit_evidence_v1(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_place_public_audit_evidence_hold_v1(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_lift_public_audit_evidence_hold_v1(uuid, uuid, text, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_evidence_retention_v1(uuid, uuid) FROM PUBLIC;
