-- Cola V2: cuántos análisis hay por delante de un trabajo en cola. Solo lectura y solo un número: nunca qué dominios.
-- Cuenta los trabajos `queued` anteriores en el orden real de reclamación (queued_at, id, como ds_claim_next_public_audit)
-- más los `running` (ocupan la capacidad del Worker). Devuelve NULL si el trabajo no existe, no es del dominio, el
-- dominio está dado de baja o el trabajo ya no está en cola. Repetible (CREATE OR REPLACE); no escribe ni toca datos.
CREATE OR REPLACE FUNCTION public.ds_public_audit_queue_ahead(p_hostname text, p_job_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT (
    SELECT count(*)::integer FROM public.ds_public_audit_jobs AS other
    WHERE (other.state = 'queued' AND (other.queued_at, other.id) < (me.queued_at, me.id))
       OR other.state = 'running'
  )
  FROM public.ds_public_audit_jobs AS me
  INNER JOIN public.ds_domains AS domains ON domains.hostname = me.hostname
  WHERE me.hostname = p_hostname AND me.id = p_job_id AND me.state = 'queued'
    AND domains.opted_out_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.ds_public_audit_queue_ahead(text, uuid) FROM PUBLIC;
