-- No es repetible por sí sola (CREATE TABLE): el ejecutor aplica todas las pendientes en UNA transacción con candado y registro.
-- Un corte de conexión durante la 109 o la 110 revierte el lote entero y se vuelve a aplicar sin residuos (ensayado con corte real).
-- Historial de rectificaciones de informes V2 publicados (dictámenes 33, 34 C2 y 35 punto 4). Spec:
-- agentic-guidelines/desarrollo-seguro/public-audit-finding-rectification-procedure.md.
-- Solo anota: el informe de ds_public_audit_reports no se modifica ni se borra por esta vía, y conserva su fecha de
-- publicación. Es un historial de solo adición, sin claves foráneas al informe: guarda la copia completa de cada
-- versión pública y debe sobrevivir a las purgas de informes.
-- Ningún rol de ejecución puede anotar; lo hace una persona operadora como propietaria del esquema. La lectura se
-- concede en el aprovisionamiento.

CREATE TABLE public.ds_public_audit_report_rectifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- El informe original, copia pública completa (nota y resultados publicados) y su huella.
  report_id uuid NOT NULL,
  report_public_json jsonb NOT NULL,
  report_sha256 text NOT NULL CHECK (report_sha256 ~ '^[0-9a-f]{64}$'),
  report_rules_version text NOT NULL,
  report_published_at timestamptz NOT NULL,
  -- Relación entre versiones: orden dentro del informe y rectificación anterior.
  sequence integer NOT NULL CHECK (sequence > 0),
  previous_rectification_id uuid,
  -- Texto público completo antes y después. La base no lo genera ni puede comprobarlo contra el informe.
  previous_version_text text NOT NULL CHECK (btrim(previous_version_text) <> ''),
  previous_version_sha256 text NOT NULL CHECK (previous_version_sha256 ~ '^[0-9a-f]{64}$'),
  posterior_version_text text NOT NULL CHECK (btrim(posterior_version_text) <> ''),
  posterior_version_sha256 text NOT NULL CHECK (posterior_version_sha256 ~ '^[0-9a-f]{64}$'),
  -- Informe posterior, si se ha publicado.
  new_report_id uuid CHECK (new_report_id <> report_id),
  new_report_public_json jsonb,
  new_report_sha256 text CHECK (new_report_sha256 ~ '^[0-9a-f]{64}$'),
  new_report_rules_version text,
  new_report_published_at timestamptz,
  new_report_public_text text CHECK (btrim(new_report_public_text) <> ''),
  new_report_text_sha256 text CHECK (new_report_text_sha256 ~ '^[0-9a-f]{64}$'),
  reviewed_at timestamptz NOT NULL,
  reason text NOT NULL
    CHECK (reason IN ('measurement_error', 'catalog_false_positive', 'wording_error', 'site_change')),
  -- NULL: el elemento afectado no está determinado.
  element_kind text CHECK (element_kind IN ('finding', 'finding_classification', 'score')),
  finding_code text,
  -- Persona o proceso que autorizó, como identificador interno.
  approver text NOT NULL CHECK (approver ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  -- Fecha de la rectificación: de ella cuentan sus cinco años.
  annotated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  annotated_by name NOT NULL DEFAULT session_user,
  CHECK (num_nulls(new_report_id, new_report_public_json, new_report_sha256, new_report_rules_version,
    new_report_published_at, new_report_public_text, new_report_text_sha256) IN (0, 7)),
  CHECK ((finding_code IS NOT NULL) = (element_kind IS NOT DISTINCT FROM 'finding'
    OR element_kind IS NOT DISTINCT FROM 'finding_classification')),
  UNIQUE (report_id, sequence),
  UNIQUE NULLS NOT DISTINCT (report_id, new_report_id, reviewed_at, reason, element_kind, finding_code, approver)
);

-- Solo adición. Cada fila no se borra antes de cinco años desde su propia fecha, tampoco por el propietario; qué
-- ocurre después está sin decidir, así que no hay purga.
CREATE FUNCTION public.ds_protect_public_audit_rectification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'public_audit_rectification_immutable';
  END IF;
  IF TG_OP = 'TRUNCATE' OR OLD.annotated_at > clock_timestamp() - interval '5 years' THEN
    RAISE EXCEPTION 'public_audit_rectification_retention_active';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER ds_public_audit_report_rectifications_retained
  BEFORE UPDATE OR DELETE ON public.ds_public_audit_report_rectifications
  FOR EACH ROW EXECUTE FUNCTION public.ds_protect_public_audit_rectification();
CREATE TRIGGER ds_public_audit_report_rectifications_not_truncated
  BEFORE TRUNCATE ON public.ds_public_audit_report_rectifications
  FOR EACH STATEMENT EXECUTE FUNCTION public.ds_protect_public_audit_rectification();

-- Única vía de escritura. Repetir la misma anotación no la duplica y devuelve la fecha de la primera.
CREATE FUNCTION public.ds_annotate_public_audit_report_rectification_v1(
  p_previous_report_id uuid,
  p_new_report_id uuid,
  p_reviewed_at timestamptz,
  p_reason text,
  p_element_kind text,
  p_finding_code text,
  p_approver text,
  p_previous_version_text text,
  p_posterior_version_text text,
  p_new_report_public_text text
) RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  report public.ds_public_audit_reports%ROWTYPE;
  new_report public.ds_public_audit_reports%ROWTYPE;
  previous public.ds_public_audit_report_rectifications%ROWTYPE;
  existing public.ds_public_audit_report_rectifications%ROWTYPE;
  marked_at timestamptz;
BEGIN
  -- Dos anotaciones simultáneas del mismo informe se ordenan: la secuencia no admite huecos ni empates.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_previous_report_id::text, 0));
  SELECT * INTO report FROM public.ds_public_audit_reports AS reports
  WHERE reports.id = p_previous_report_id
    AND reports.report_json->>'policyVersion' = 'public-audit-published-report-v2';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'public_audit_rectification_report_unavailable';
  END IF;
  IF p_new_report_id IS NOT NULL THEN
    SELECT * INTO new_report FROM public.ds_public_audit_reports AS reports
    WHERE reports.id = p_new_report_id AND reports.id <> report.id AND reports.hostname = report.hostname
      AND reports.created_at > report.created_at
      AND reports.report_json->>'policyVersion' = 'public-audit-published-report-v2';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'public_audit_rectification_new_report_invalid';
    END IF;
  END IF;
  IF p_reviewed_at IS NULL OR p_reviewed_at < report.completed_at OR p_reviewed_at > clock_timestamp() THEN
    RAISE EXCEPTION 'public_audit_rectification_review_date_invalid';
  END IF;
  IF p_reason IS NULL
    OR p_reason NOT IN ('measurement_error', 'catalog_false_positive', 'wording_error', 'site_change') THEN
    RAISE EXCEPTION 'public_audit_rectification_reason_invalid';
  END IF;
  IF p_approver IS NULL OR p_approver !~ '^[a-z0-9][a-z0-9_-]{1,63}$' THEN
    RAISE EXCEPTION 'public_audit_rectification_approver_invalid';
  END IF;
  IF p_previous_version_text IS NULL OR btrim(p_previous_version_text) = ''
    OR p_posterior_version_text IS NULL OR btrim(p_posterior_version_text) = ''
    OR p_posterior_version_text = p_previous_version_text
    OR (p_new_report_id IS NULL) <> (p_new_report_public_text IS NULL)
    OR btrim(p_new_report_public_text) = '' THEN
    RAISE EXCEPTION 'public_audit_rectification_version_invalid';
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

  -- Repetir la misma rectificación devuelve su fecha; con otros textos se rechaza, no se descartan en silencio.
  SELECT * INTO existing FROM public.ds_public_audit_report_rectifications AS marks
  WHERE marks.report_id = p_previous_report_id AND marks.reviewed_at = p_reviewed_at
    AND marks.reason = p_reason AND marks.approver = p_approver
    AND marks.new_report_id IS NOT DISTINCT FROM p_new_report_id
    AND marks.element_kind IS NOT DISTINCT FROM p_element_kind
    AND marks.finding_code IS NOT DISTINCT FROM p_finding_code;
  IF FOUND THEN
    IF existing.previous_version_text <> p_previous_version_text
      OR existing.posterior_version_text <> p_posterior_version_text
      OR existing.new_report_public_text IS DISTINCT FROM p_new_report_public_text THEN
      RAISE EXCEPTION 'public_audit_rectification_version_conflict';
    END IF;
    RETURN existing.annotated_at;
  END IF;

  SELECT * INTO previous FROM public.ds_public_audit_report_rectifications AS marks
  WHERE marks.report_id = p_previous_report_id ORDER BY marks.sequence DESC LIMIT 1;

  INSERT INTO public.ds_public_audit_report_rectifications
    (report_id, report_public_json, report_sha256, report_rules_version, report_published_at,
     sequence, previous_rectification_id,
     previous_version_text, previous_version_sha256, posterior_version_text, posterior_version_sha256,
     new_report_id, new_report_public_json, new_report_sha256, new_report_rules_version, new_report_published_at,
     new_report_public_text, new_report_text_sha256,
     reviewed_at, reason, element_kind, finding_code, approver)
  VALUES
    (report.id, report.report_json, encode(sha256(convert_to(report.report_json::text, 'UTF8')), 'hex'),
     report.report_json->>'deterministicRulesVersion', report.created_at,
     coalesce(previous.sequence, 0) + 1, previous.id,
     p_previous_version_text, encode(sha256(convert_to(p_previous_version_text, 'UTF8')), 'hex'),
     p_posterior_version_text, encode(sha256(convert_to(p_posterior_version_text, 'UTF8')), 'hex'),
     new_report.id, new_report.report_json,
     encode(sha256(convert_to(new_report.report_json::text, 'UTF8')), 'hex'),
     new_report.report_json->>'deterministicRulesVersion', new_report.created_at,
     p_new_report_public_text, encode(sha256(convert_to(p_new_report_public_text, 'UTF8')), 'hex'),
     p_reviewed_at, p_reason, p_element_kind, p_finding_code, p_approver)
  RETURNING annotated_at INTO marked_at;
  RETURN marked_at;
END;
$$;

-- Lectura pública: fecha de la revisión, elemento y si es un cambio posterior del sitio (que no señala elemento).
-- El resto del motivo, las versiones, las huellas y quién aprobó o anotó no salen.
CREATE FUNCTION public.ds_read_public_audit_report_rectifications_v1(p_report_id uuid)
RETURNS TABLE (reviewed_at timestamptz, element_kind text, finding_code text, site_change boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT DISTINCT marks.reviewed_at,
    CASE WHEN marks.reason = 'site_change' THEN NULL ELSE marks.element_kind END,
    CASE WHEN marks.reason = 'site_change' THEN NULL ELSE marks.finding_code END,
    marks.reason = 'site_change'
  FROM public.ds_public_audit_report_rectifications AS marks
  INNER JOIN public.ds_public_audit_reports AS reports ON reports.id = marks.report_id
  INNER JOIN public.ds_domains AS domains ON domains.hostname = reports.hostname
  WHERE marks.report_id = p_report_id AND domains.opted_out_at IS NULL
  ORDER BY 1, 2, 3, 4
$$;

REVOKE ALL ON TABLE public.ds_public_audit_report_rectifications FROM PUBLIC, ds_read;
REVOKE ALL ON FUNCTION public.ds_protect_public_audit_rectification() FROM PUBLIC, ds_read;
REVOKE ALL ON FUNCTION public.ds_annotate_public_audit_report_rectification_v1(uuid, uuid, timestamptz, text, text, text, text, text, text, text)
  FROM PUBLIC, ds_read;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_report_rectifications_v1(uuid) FROM PUBLIC, ds_read;
