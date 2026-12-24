-- FC1: ninguna ruta de la base de datos deja un trabajo V2 en `failed` sin categoría cerrada
-- (especificación public-audit-v2-failure-categories.md, sección 5). Repetible: CREATE OR REPLACE conserva los privilegios
-- y la firma de cada función. No modifica filas: los trabajos fallidos ya guardados sin categoría siguen en NULL y la
-- pantalla les muestra el texto genérico aprobado.

-- 1) Recuperación de un lease agotado en el tercer intento: el sistema cierra el trabajo sin causa de procesador,
--    así que la categoría es `internal_failure` (la más próxima del vocabulario para un fallo propio que no es de red,
--    tiempo ni procesador).
CREATE OR REPLACE FUNCTION public.ds_recover_expired_public_audits(p_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE recovered integer;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN RAISE EXCEPTION 'invalid_public_audit_recovery_limit'; END IF;
  WITH expired AS (
    SELECT id FROM public.ds_public_audit_jobs
    WHERE state = 'running' AND lease_until <= clock_timestamp()
    ORDER BY lease_until, id FOR UPDATE SKIP LOCKED LIMIT p_limit
  ), changed AS (
    UPDATE public.ds_public_audit_jobs AS jobs
    SET state = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'queued' END,
      available_at = clock_timestamp(), lease_until = NULL, lease_token = NULL,
      finished_at = CASE WHEN attempts >= 3 THEN clock_timestamp() ELSE NULL END,
      public_error_code = CASE WHEN attempts >= 3 THEN 'lease_expired' ELSE NULL END,
      failure_category = CASE WHEN attempts >= 3 THEN 'internal_failure' ELSE NULL END,
      progress_json = CASE WHEN attempts >= 3 THEN progress_json ELSE NULL END
    FROM expired WHERE jobs.id = expired.id RETURNING jobs.id
  ) SELECT count(*)::integer INTO recovered FROM changed;
  RETURN recovered;
END;
$$;

-- 2) Cierre de tres argumentos sin causa declarada: `undetermined_cause` (regla 27.1; el worker lo usa igual cuando
--    no hay causa). Delega en la función con categoría, que valida el código de error y finaliza el trabajo.
CREATE OR REPLACE FUNCTION public.ds_fail_public_audit(
  p_job_id uuid,
  p_lease_token uuid,
  p_error_code text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RETURN public.ds_fail_public_audit_with_category(p_job_id, p_lease_token, p_error_code, 'undetermined_cause');
END;
$$;
