-- Purga de dominios dados de alta por solicitud que nunca llegaron a tener nada (p. ej. nombres inventados). Un dominio
-- `on_demand` se borra a los 30 días si no tiene informe (V2 ni V1), trabajo (V2 ni V1), análisis, certificación ni
-- baja (`opted_out_at` se conserva siempre: es la lista de exclusión). Por lotes, con el mismo candado que la admisión
-- (no compite con un alta en curso). Solo borra filas de ds_domains; no toca ninguna otra tabla.
-- Repetible: CREATE OR REPLACE. El corte no puede ser más reciente que 30 días.
CREATE OR REPLACE FUNCTION public.ds_purge_stale_domains(p_cutoff timestamptz, p_batch integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  deleted_rows integer;
BEGIN
  IF p_cutoff > now() - interval '30 days' THEN
    RAISE EXCEPTION 'stale_domain_retention_window_not_reached';
  END IF;
  IF p_batch IS NULL OR p_batch < 1 OR p_batch > 5000 THEN
    RAISE EXCEPTION 'stale_domain_batch_invalid';
  END IF;
  PERFORM pg_advisory_xact_lock(728194034);
  DELETE FROM public.ds_domains AS d
  WHERE d.hostname IN (
    SELECT s.hostname FROM public.ds_domains AS s
    WHERE s.enrollment = 'on_demand' AND s.opted_out_at IS NULL AND s.created_at < p_cutoff
      AND NOT EXISTS (SELECT 1 FROM public.ds_public_audit_reports r WHERE r.hostname = s.hostname)
      AND NOT EXISTS (SELECT 1 FROM public.ds_public_audit_jobs j WHERE j.hostname = s.hostname)
      AND NOT EXISTS (SELECT 1 FROM public.ds_scan_jobs j WHERE j.hostname = s.hostname)
      AND NOT EXISTS (SELECT 1 FROM public.ds_scan_runs r WHERE r.hostname = s.hostname)
      AND NOT EXISTS (SELECT 1 FROM public.ds_beta_certifications c WHERE c.hostname = s.hostname)
    ORDER BY s.created_at
    LIMIT p_batch
    FOR UPDATE SKIP LOCKED
  );
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  RETURN deleted_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.ds_purge_stale_domains(timestamptz, integer) FROM PUBLIC;
