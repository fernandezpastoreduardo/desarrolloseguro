-- Marcas de rectificación de informes V2 publicados (dictamen 33). Spec: agentic-guidelines/desarrollo-seguro/
-- public-audit-finding-rectification-procedure.md («Marca de rectificación en el informe»).
-- Solo anota: el informe de ds_public_audit_reports no se modifica ni se borra. Es un historial de solo adición.
-- Ningún rol de ejecución puede anotar; lo hace una persona operadora como propietaria del esquema. La lectura se
-- concede en el aprovisionamiento. No hay texto libre: motivo y elemento son listas cerradas.

CREATE TABLE public.ds_public_audit_report_rectifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.ds_public_audit_reports(id) ON DELETE CASCADE,
  reviewed_at timestamptz NOT NULL,
  reason text NOT NULL
    CHECK (reason IN ('measurement_error', 'catalog_false_positive', 'wording_error')),
  -- NULL: el elemento afectado no está determinado.
  element_kind text CHECK (element_kind IN ('finding', 'finding_classification', 'score')),
  finding_code text,
  -- Versión revisada: reglas con las que se publicó y huella del contenido exacto que se revisó.
  reviewed_rules_version text NOT NULL,
  reviewed_report_sha256 text NOT NULL CHECK (reviewed_report_sha256 ~ '^[0-9a-f]{64}$'),
  annotated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  annotated_by name NOT NULL DEFAULT session_user,
  CHECK ((finding_code IS NOT NULL) = (element_kind IS NOT DISTINCT FROM 'finding'
    OR element_kind IS NOT DISTINCT FROM 'finding_classification')),
  UNIQUE NULLS NOT DISTINCT (report_id, reviewed_at, reason, element_kind, finding_code)
);

CREATE TRIGGER ds_public_audit_report_rectifications_immutable
  BEFORE UPDATE OR DELETE ON public.ds_public_audit_report_rectifications
  FOR EACH ROW EXECUTE FUNCTION public.ds_reject_report_mutation();

-- Única vía de escritura. Repetir la misma marca no la duplica y devuelve la fecha de la primera anotación.
CREATE FUNCTION public.ds_annotate_public_audit_report_rectification_v1(
  p_report_id uuid,
  p_reviewed_at timestamptz,
  p_reason text,
  p_element_kind text,
  p_finding_code text
) RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  report public.ds_public_audit_reports%ROWTYPE;
  marked_at timestamptz;
BEGIN
  SELECT * INTO report FROM public.ds_public_audit_reports AS reports
  WHERE reports.id = p_report_id
    AND reports.report_json->>'policyVersion' = 'public-audit-published-report-v2';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'public_audit_rectification_report_unavailable';
  END IF;
  IF p_reviewed_at IS NULL OR p_reviewed_at < report.completed_at OR p_reviewed_at > clock_timestamp() THEN
    RAISE EXCEPTION 'public_audit_rectification_review_date_invalid';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('measurement_error', 'catalog_false_positive', 'wording_error') THEN
    RAISE EXCEPTION 'public_audit_rectification_reason_invalid';
  END IF;

  IF p_element_kind IS NULL THEN
    IF p_finding_code IS NOT NULL THEN
      RAISE EXCEPTION 'public_audit_rectification_element_invalid';
    END IF;
  ELSIF p_element_kind = 'score' THEN
    -- La nota que se muestra: la de scoreV3 si existe; si no, la del informe.
    IF p_finding_code IS NOT NULL OR (CASE WHEN report.report_json ? 'scoreV3'
        THEN report.report_json->'scoreV3'->>'score'
        ELSE report.report_json->'score'->>'value' END) IS NULL THEN
      RAISE EXCEPTION 'public_audit_rectification_element_invalid';
    END IF;
  ELSIF p_element_kind IN ('finding', 'finding_classification') THEN
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(report.report_json->'findings') AS findings(finding)
      WHERE findings.finding->>'findingCode' = p_finding_code
    ) THEN
      RAISE EXCEPTION 'public_audit_rectification_element_invalid';
    END IF;
  ELSE
    RAISE EXCEPTION 'public_audit_rectification_element_invalid';
  END IF;

  INSERT INTO public.ds_public_audit_report_rectifications
    (report_id, reviewed_at, reason, element_kind, finding_code, reviewed_rules_version, reviewed_report_sha256)
  VALUES
    (p_report_id, p_reviewed_at, p_reason, p_element_kind, p_finding_code,
     report.report_json->>'deterministicRulesVersion',
     encode(sha256(convert_to(report.report_json::text, 'UTF8')), 'hex'))
  ON CONFLICT (report_id, reviewed_at, reason, element_kind, finding_code) DO NOTHING;

  SELECT marks.annotated_at INTO marked_at
  FROM public.ds_public_audit_report_rectifications AS marks
  WHERE marks.report_id = p_report_id AND marks.reviewed_at = p_reviewed_at AND marks.reason = p_reason
    AND marks.element_kind IS NOT DISTINCT FROM p_element_kind
    AND marks.finding_code IS NOT DISTINCT FROM p_finding_code;
  RETURN marked_at;
END;
$$;

-- Historial público: fecha de la revisión y elemento. El motivo, la versión y quién anotó no salen.
CREATE FUNCTION public.ds_read_public_audit_report_rectifications_v1(p_report_id uuid)
RETURNS TABLE (reviewed_at timestamptz, element_kind text, finding_code text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT DISTINCT marks.reviewed_at, marks.element_kind, marks.finding_code
  FROM public.ds_public_audit_report_rectifications AS marks
  INNER JOIN public.ds_public_audit_reports AS reports ON reports.id = marks.report_id
  INNER JOIN public.ds_domains AS domains ON domains.hostname = reports.hostname
  WHERE marks.report_id = p_report_id AND domains.opted_out_at IS NULL
  ORDER BY marks.reviewed_at, marks.element_kind, marks.finding_code
$$;

REVOKE ALL ON TABLE public.ds_public_audit_report_rectifications FROM PUBLIC, ds_read;
REVOKE ALL ON FUNCTION public.ds_annotate_public_audit_report_rectification_v1(uuid, timestamptz, text, text, text)
  FROM PUBLIC, ds_read;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_report_rectifications_v1(uuid) FROM PUBLIC, ds_read;
