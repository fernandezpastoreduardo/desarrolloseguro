-- Marca de rectificación de informes V2 publicados. Spec: agentic-guidelines/desarrollo-seguro/
-- public-audit-finding-rectification-procedure.md («Marca de rectificación en el informe»).
-- Solo anota: el informe de ds_public_audit_reports no se modifica ni se borra. Ningún rol de ejecución puede
-- anotar; lo hace una persona operadora como propietaria del esquema. La lectura se concede en el aprovisionamiento.

CREATE TABLE public.ds_public_audit_report_rectifications (
  report_id uuid PRIMARY KEY REFERENCES public.ds_public_audit_reports(id) ON DELETE CASCADE,
  annotated_at timestamptz NOT NULL DEFAULT now(),
  annotated_by name NOT NULL DEFAULT session_user
);

CREATE TRIGGER ds_public_audit_report_rectifications_immutable
  BEFORE UPDATE OR DELETE ON public.ds_public_audit_report_rectifications
  FOR EACH ROW EXECUTE FUNCTION public.ds_reject_report_mutation();

-- Única vía de escritura. Idempotente: repetirla conserva la fecha y el autor de la primera marca.
CREATE FUNCTION public.ds_annotate_public_audit_report_rectification_v1(p_report_id uuid)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  marked_at timestamptz;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.ds_public_audit_reports AS reports
    WHERE reports.id = p_report_id
      AND reports.report_json->>'policyVersion' = 'public-audit-published-report-v2'
  ) THEN
    RAISE EXCEPTION 'public_audit_rectification_report_unavailable';
  END IF;

  INSERT INTO public.ds_public_audit_report_rectifications(report_id)
  VALUES (p_report_id)
  ON CONFLICT (report_id) DO NOTHING;

  SELECT rectifications.annotated_at INTO marked_at
  FROM public.ds_public_audit_report_rectifications AS rectifications
  WHERE rectifications.report_id = p_report_id;
  RETURN marked_at;
END;
$$;

CREATE FUNCTION public.ds_read_public_audit_report_rectification_v1(p_report_id uuid)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT rectifications.annotated_at
  FROM public.ds_public_audit_report_rectifications AS rectifications
  INNER JOIN public.ds_public_audit_reports AS reports ON reports.id = rectifications.report_id
  INNER JOIN public.ds_domains AS domains ON domains.hostname = reports.hostname
  WHERE rectifications.report_id = p_report_id AND domains.opted_out_at IS NULL
$$;

REVOKE ALL ON TABLE public.ds_public_audit_report_rectifications FROM PUBLIC, ds_read;
REVOKE ALL ON FUNCTION public.ds_annotate_public_audit_report_rectification_v1(uuid) FROM PUBLIC, ds_read;
REVOKE ALL ON FUNCTION public.ds_read_public_audit_report_rectification_v1(uuid) FROM PUBLIC, ds_read;
