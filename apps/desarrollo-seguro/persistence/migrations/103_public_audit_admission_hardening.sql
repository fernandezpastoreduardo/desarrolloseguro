-- Endurecimiento de la admisión (SEGADM + FLW2-T6, unidos en una sola definición; sustituye a la 101 de nodo/SEGADM):
-- 1. Cola llena: una solicitud de un dominio nuevo no lo da de alta (antes la fila quedaba y gastaba un hueco).
-- 2. Puerta de 10 minutos (101): un informe `complete` de menos de 10 min se devuelve en vez de encolar otro; un
--    incomplete o failed no bloquea.
-- 3. Cupo de altas `on_demand` (V1 y V2 comparten 1000): solo cuentan los dominios con algún informe (V2 o V1) o dados de
--    alta hace menos de 24 h. Un dominio inventado sin informe deja de gastar cupo al día siguiente.
-- Repetible: CREATE OR REPLACE con las definiciones completas vigentes (101 y 063); mantiene los privilegios.
-- ATENCIÓN: otra migración que redefina estas funciones debe conservar las tres reglas.
CREATE OR REPLACE FUNCTION public.ds_on_demand_enrolled_count()
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT count(*)::integer FROM public.ds_domains AS d
  WHERE d.enrollment = 'on_demand'
    AND (d.created_at > now() - interval '24 hours'
      OR EXISTS (SELECT 1 FROM public.ds_public_audit_reports r WHERE r.hostname = d.hostname)
      OR EXISTS (SELECT 1 FROM public.ds_scan_runs r WHERE r.hostname = d.hostname));
$$;
REVOKE ALL ON FUNCTION public.ds_on_demand_enrolled_count() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.ds_enqueue_public_audit(p_hostname text, p_target_url text)
RETURNS TABLE(outcome text, job_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  existing public.ds_public_audit_jobs%ROWTYPE;
  recent public.ds_public_audit_jobs%ROWTYPE;
  inserted_id uuid;
  registered_domains integer;
BEGIN
  IF p_hostname ~* '(^|\.)(localhost|local|internal|test|invalid|example|onion|home\.arpa)$' THEN
    RAISE EXCEPTION 'hostname_reserved_suffix';
  END IF;

  IF p_hostname IS NULL OR length(p_hostname) > 253 OR p_hostname !~
    '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$'
    OR p_hostname ~ '^[0-9]+(\.[0-9]+){3}$'
    OR p_target_url IS NULL OR length(p_target_url) > 2048 OR p_target_url ~ '[?#]'
    OR p_target_url !~ '^https?://[^/:?#]+(:80|:443)?(/[^?#]*)?$'
    OR p_target_url ~ '^https://[^/]+:80(/|$)'
    OR p_target_url ~ '^http://[^/]+:443(/|$)'
    OR lower(substring(p_target_url FROM '^https?://([^/:?#]+)')) <> p_hostname THEN
    RAISE EXCEPTION 'invalid_public_audit_admission';
  END IF;

  PERFORM pg_advisory_xact_lock(728194034);
  IF NOT EXISTS (SELECT 1 FROM public.ds_domains WHERE hostname = p_hostname) THEN
    registered_domains := public.ds_on_demand_enrolled_count();
    IF registered_domains >= 1000 THEN
      RETURN QUERY SELECT 'capacity_reached'::text, NULL::uuid;
      RETURN;
    END IF;
    IF (SELECT count(*) FROM public.ds_public_audit_jobs WHERE state = 'queued') >= 10 THEN
      RETURN QUERY SELECT 'capacity_reached'::text, NULL::uuid;
      RETURN;
    END IF;
    INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
      VALUES (p_hostname, 'on_demand', 'domain-v5')
      ON CONFLICT (hostname) DO NOTHING;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.ds_domains WHERE hostname = p_hostname AND opted_out_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'public_audit_domain_unavailable';
  END IF;
  SELECT * INTO existing FROM public.ds_public_audit_jobs
  WHERE hostname = p_hostname AND state IN ('queued', 'running') FOR UPDATE;
  IF FOUND THEN
    RETURN QUERY SELECT existing.state, existing.id;
    RETURN;
  END IF;
  SELECT * INTO recent FROM public.ds_public_audit_jobs
  WHERE hostname = p_hostname AND state = 'complete' AND report_id IS NOT NULL
    AND finished_at > clock_timestamp() - interval '10 minutes'
  ORDER BY finished_at DESC
  LIMIT 1;
  IF FOUND THEN
    RETURN QUERY SELECT recent.state, recent.id;
    RETURN;
  END IF;
  IF (SELECT count(*) FROM public.ds_public_audit_jobs WHERE state = 'queued') >= 10 THEN
    RETURN QUERY SELECT 'capacity_reached'::text, NULL::uuid;
    RETURN;
  END IF;
  INSERT INTO public.ds_public_audit_jobs(hostname, target_url)
    VALUES (p_hostname, p_target_url) RETURNING id INTO inserted_id;
  RETURN QUERY SELECT 'queued'::text, inserted_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_request_on_demand_target_scan(
  p_hostname text,
  p_target_url text
)
RETURNS TABLE (outcome text, entity_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  opted_out_at timestamptz;
  stored_domains integer;
BEGIN
  IF p_hostname IS NULL OR octet_length(p_hostname) > 253 OR p_hostname <> lower(p_hostname)
    OR p_hostname ~ '[^a-z0-9.-]' OR p_hostname !~ '\.'
    OR p_hostname ~ '(^\.|\.$|\.\.|^[0-9]+(\.[0-9]+){3}$)'
    OR EXISTS (
      SELECT 1 FROM unnest(string_to_array(p_hostname, '.')) AS labels(label)
      WHERE length(label) > 63 OR label !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'
    ) OR NOT public.ds_valid_scan_target_url(p_hostname, p_target_url) THEN
    RAISE EXCEPTION 'invalid_scan_target_url';
  END IF;
  PERFORM pg_advisory_xact_lock(728194034);
  SELECT domains.opted_out_at INTO opted_out_at FROM public.ds_domains AS domains
  WHERE domains.hostname = p_hostname FOR SHARE;
  IF NOT FOUND THEN
    stored_domains := public.ds_on_demand_enrolled_count();
    IF stored_domains >= 1000 THEN
      RETURN QUERY SELECT 'capacity_reached'::text, NULL::uuid; RETURN;
    END IF;
    IF (SELECT count(*) FROM public.ds_scan_jobs AS jobs WHERE jobs.state = 'queued') >= 10 THEN
      RETURN QUERY SELECT 'capacity_reached'::text, NULL::uuid; RETURN;
    END IF;
    INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
    VALUES (p_hostname, 'on_demand', 'domain-v5') ON CONFLICT(hostname) DO NOTHING;
  ELSIF opted_out_at IS NOT NULL THEN
    RETURN QUERY SELECT 'unavailable'::text, NULL::uuid; RETURN;
  END IF;
  RETURN QUERY SELECT * FROM public.ds_ensure_fresh_url_scan(p_hostname, p_target_url);
END;
$$;
