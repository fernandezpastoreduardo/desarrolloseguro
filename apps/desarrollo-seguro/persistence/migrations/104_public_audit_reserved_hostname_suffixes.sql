-- Dictamen 34 (2026-12-24) y H-1: ds_enqueue_public_audit rechaza nombres y sufijos reservados de la lista vigente:
-- localhost, .localhost, .test, .example, .invalid, .local, home.arpa (también exacto), .home.arpa, y los sufijos
-- de red interna .lan .home .corp .intranet .localdomain (estos últimos son decisión de política, no norma).
-- No añade .arpa en general.
-- La regex de la línea IF cubre el apex exacto «home.arpa» porque (^|\.) admite el inicio de cadena.
-- La lista debe coincidir con core/src/hostname-policy.ts (RESERVED_NAMES, RESERVED_SUFFIXES); el test
-- core/src/hostname-policy-sql-parity.spec.ts compara ambas. Repetible: CREATE OR REPLACE con la definición vigente
-- (097) más la lista ampliada; los privilegios existentes se mantienen.
CREATE OR REPLACE FUNCTION public.ds_enqueue_public_audit(p_hostname text, p_target_url text)
RETURNS TABLE(outcome text, job_id uuid)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  existing public.ds_public_audit_jobs%ROWTYPE;
  inserted_id uuid;
  registered_domains integer;
BEGIN
  IF p_hostname ~* '(^|\.)(localhost|local|internal|test|invalid|example|onion|home\.arpa|lan|home|corp|intranet|localdomain)$' THEN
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
    SELECT count(*)::integer INTO registered_domains FROM public.ds_domains
      WHERE enrollment = 'on_demand';
    IF registered_domains >= 1000 THEN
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
  IF (SELECT count(*) FROM public.ds_public_audit_jobs WHERE state = 'queued') >= 10 THEN
    RETURN QUERY SELECT 'capacity_reached'::text, NULL::uuid;
    RETURN;
  END IF;
  INSERT INTO public.ds_public_audit_jobs(hostname, target_url)
    VALUES (p_hostname, p_target_url) RETURNING id INTO inserted_id;
  RETURN QUERY SELECT 'queued'::text, inserted_id;
END;
$$;
