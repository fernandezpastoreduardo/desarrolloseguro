-- Cierre, retención en suspenso y purga de las solicitudes de revisión (FORM; dictámenes 38 y 39; especificación
-- formulario-retirada-informe.md §9 y §18). A los 12 meses desde el cierre se borran los datos del solicitante y se
-- conserva el expediente (informe, tipo, fechas y resultado). El legal hold excluye solo el expediente marcado.
-- Cierre y hold son funciones del propietario del esquema (operación manual): la API no recibe EXECUTE.

ALTER TABLE public.ds_review_requests
  ADD COLUMN legal_hold boolean NOT NULL DEFAULT false,
  ADD COLUMN purged_at timestamptz,
  ALTER COLUMN reason DROP NOT NULL,
  ALTER COLUMN contact_email DROP NOT NULL,
  ADD CONSTRAINT ds_review_requests_data_until_purge CHECK (
    purged_at IS NOT NULL OR (reason IS NOT NULL AND contact_email IS NOT NULL)
  ),
  ADD CONSTRAINT ds_review_requests_purged_is_closed_and_empty CHECK (
    purged_at IS NULL OR (
      closed_at IS NOT NULL AND reason IS NULL AND contact_email IS NULL
      AND requester_name IS NULL AND evidence IS NULL
    )
  ),
  ADD CONSTRAINT ds_review_requests_closed_after_reply CHECK (
    closed_at IS NULL OR (decided_at IS NOT NULL AND responded_at IS NOT NULL)
  );

CREATE OR REPLACE FUNCTION public.ds_close_public_review_request(
  p_request_id uuid,
  p_outcome text,
  p_decided_at timestamptz,
  p_responded_at timestamptz
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  closed timestamptz;
BEGIN
  IF p_decided_at IS NULL OR p_responded_at IS NULL
     OR p_responded_at < p_decided_at OR p_responded_at > now() THEN
    RAISE EXCEPTION 'public_review_closure_dates_invalid';
  END IF;
  IF p_outcome IS NULL THEN
    RAISE EXCEPTION 'public_review_closure_outcome_missing';
  END IF;
  UPDATE public.ds_review_requests AS r
     SET closure_outcome = p_outcome,
         decided_at = p_decided_at,
         responded_at = p_responded_at,
         closed_at = now()
   WHERE r.request_id = p_request_id
     AND r.closed_at IS NULL
  RETURNING r.closed_at INTO closed;
  IF closed IS NULL THEN
    RAISE EXCEPTION 'public_review_request_not_closable';
  END IF;
  RETURN closed;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_set_public_review_legal_hold(p_request_id uuid, p_hold boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  changed integer;
BEGIN
  IF p_hold IS NULL THEN
    RAISE EXCEPTION 'public_review_legal_hold_invalid';
  END IF;
  UPDATE public.ds_review_requests AS r
     SET legal_hold = p_hold
   WHERE r.request_id = p_request_id
     AND r.purged_at IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN
    RAISE EXCEPTION 'public_review_request_not_holdable';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_purge_closed_review_requests()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  purged integer;
BEGIN
  WITH redacted AS (
    UPDATE public.ds_review_requests AS r
       SET reason = NULL,
           contact_email = NULL,
           requester_name = NULL,
           evidence = NULL,
           purged_at = now()
     WHERE r.closed_at <= now() - interval '12 months'
       AND r.purged_at IS NULL
       AND NOT r.legal_hold
    RETURNING r.request_id
  ), dropped AS (
    -- Un aviso interno aún sin enviar ya no tiene datos que enviar.
    UPDATE public.ds_review_mail_outbox AS o
       SET status = 'dead', last_error_code = 'request_purged'
      FROM redacted
     WHERE o.request_id = redacted.request_id
       AND o.status IN ('pending', 'retryable')
  )
  SELECT count(*)::integer INTO purged FROM redacted;
  RETURN purged;
END;
$$;

REVOKE ALL ON FUNCTION public.ds_close_public_review_request(uuid, text, timestamptz, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_set_public_review_legal_hold(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_purge_closed_review_requests() FROM PUBLIC;
