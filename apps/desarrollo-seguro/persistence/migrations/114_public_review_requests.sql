-- Solicitudes de revisión de informes (FORM). Especificación: agentic-guidelines/desarrollo-seguro/formulario-retirada-informe.md
-- (§3, §9, §16.5), dictámenes 38 y 39. La API solo accede por funciones SECURITY DEFINER: no recibe permisos sobre tablas.
-- La solicitud y su entrada de envío se insertan en una única llamada (una sentencia = una transacción).
-- Un estado `dead` no borra la solicitud. Retención de 12 meses desde el cierre: la purga NO está implementada aquí.

CREATE TABLE public.ds_review_requests (
  request_id uuid PRIMARY KEY,
  received_at timestamptz NOT NULL,
  hostname text NOT NULL CHECK (char_length(hostname) BETWEEN 1 AND 253),
  report_id uuid NOT NULL,
  request_type text NOT NULL CHECK (request_type IN (
    'factual_error', 'personal_data_rectification', 'personal_data_erasure', 'other_review'
  )),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  contact_email text NOT NULL CHECK (char_length(contact_email) BETWEEN 3 AND 254),
  requester_name text CHECK (requester_name IS NULL OR char_length(requester_name) BETWEEN 1 AND 200),
  identity_verification_provided boolean NOT NULL DEFAULT false,
  evidence text CHECK (evidence IS NULL OR char_length(evidence) BETWEEN 1 AND 2000),
  decided_at timestamptz,
  responded_at timestamptz,
  closed_at timestamptz,
  -- 'administratively_closed': cierre automático a los 12 meses de la recepción sin decisión (dictamen 40 C1); solo
  -- lo pone ds_purge_closed_review_requests, nunca la API (ds_close_public_review_request lo rechaza).
  closure_outcome text CHECK (closure_outcome IS NULL OR closure_outcome IN (
    'accepted', 'rejected', 'incomplete', 'out_of_scope', 'administratively_closed'
  )),
  -- Dictamen 40 A3: la casilla de autorización solo se exige para la rectificación; la supresión no la lleva.
  CHECK (
    request_type <> 'personal_data_rectification'
    OR identity_verification_provided
  ),
  CHECK ((closed_at IS NULL) = (closure_outcome IS NULL))
);

CREATE TABLE public.ds_review_mail_outbox (
  request_id uuid PRIMARY KEY REFERENCES public.ds_review_requests(request_id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'retryable', 'sent', 'dead')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 100),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error_code text CHECK (last_error_code IS NULL OR last_error_code ~ '^[a-z][a-z0-9_]{0,63}$'),
  sent_at timestamptz,
  CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);

CREATE INDEX ds_review_mail_outbox_due
  ON public.ds_review_mail_outbox(next_attempt_at)
  WHERE status IN ('pending', 'retryable');

CREATE OR REPLACE FUNCTION public.ds_insert_public_review_request(
  p_request_id uuid,
  p_received_at timestamptz,
  p_hostname text,
  p_report_id uuid,
  p_request_type text,
  p_reason text,
  p_contact_email text,
  p_requester_name text,
  p_identity_verification_provided boolean,
  p_evidence text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.ds_review_requests (
    request_id, received_at, hostname, report_id, request_type, reason,
    contact_email, requester_name, identity_verification_provided, evidence
  ) VALUES (
    p_request_id, p_received_at, p_hostname, p_report_id, p_request_type, p_reason,
    p_contact_email, p_requester_name, p_identity_verification_provided, p_evidence
  );
  INSERT INTO public.ds_review_mail_outbox (request_id) VALUES (p_request_id);
  RETURN p_request_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_claim_public_review_mail(p_limit integer, p_lease_seconds integer)
RETURNS TABLE (
  claimed_request_id uuid,
  claimed_hostname text,
  claimed_report_id uuid,
  claimed_request_type text,
  claimed_contact_email text,
  claimed_reason text,
  claimed_received_at timestamptz,
  claimed_attempts integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 50 THEN
    RAISE EXCEPTION 'public_review_mail_claim_limit_invalid';
  END IF;
  IF p_lease_seconds IS NULL OR p_lease_seconds < 1 OR p_lease_seconds > 3600 THEN
    RAISE EXCEPTION 'public_review_mail_lease_invalid';
  END IF;
  RETURN QUERY
  WITH due AS (
    SELECT o.request_id
      FROM public.ds_review_mail_outbox AS o
     WHERE o.status IN ('pending', 'retryable')
       AND o.next_attempt_at <= now()
     ORDER BY o.next_attempt_at, o.request_id
     LIMIT p_limit
     FOR UPDATE OF o SKIP LOCKED
  ), leased AS (
    UPDATE public.ds_review_mail_outbox AS o
       SET attempts = o.attempts + 1,
           next_attempt_at = now() + make_interval(secs => p_lease_seconds)
      FROM due
     WHERE o.request_id = due.request_id
    RETURNING o.request_id, o.attempts
  )
  SELECT r.request_id, r.hostname, r.report_id, r.request_type, r.contact_email,
         r.reason, r.received_at, leased.attempts
    FROM leased
    JOIN public.ds_review_requests AS r ON r.request_id = leased.request_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.ds_settle_public_review_mail(
  p_request_id uuid,
  p_status text,
  p_next_attempt_at timestamptz,
  p_error_code text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  settled integer;
BEGIN
  IF p_status NOT IN ('sent', 'retryable', 'dead') THEN
    RAISE EXCEPTION 'public_review_mail_status_invalid';
  END IF;
  IF p_status = 'retryable' AND p_next_attempt_at IS NULL THEN
    RAISE EXCEPTION 'public_review_mail_retry_time_missing';
  END IF;
  UPDATE public.ds_review_mail_outbox AS o
     SET status = p_status,
         next_attempt_at = CASE WHEN p_status = 'retryable' THEN p_next_attempt_at ELSE o.next_attempt_at END,
         last_error_code = p_error_code,
         sent_at = CASE WHEN p_status = 'sent' THEN now() ELSE NULL END
   WHERE o.request_id = p_request_id
     AND o.status IN ('pending', 'retryable');
  GET DIAGNOSTICS settled = ROW_COUNT;
  IF settled <> 1 THEN
    RAISE EXCEPTION 'public_review_mail_not_settleable';
  END IF;
END;
$$;

REVOKE ALL ON TABLE public.ds_review_requests, public.ds_review_mail_outbox FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_insert_public_review_request(uuid, timestamptz, text, uuid, text, text, text, text, boolean, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_claim_public_review_mail(integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_settle_public_review_mail(uuid, text, timestamptz, text) FROM PUBLIC;
