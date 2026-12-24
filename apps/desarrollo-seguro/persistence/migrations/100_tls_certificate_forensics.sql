-- Evidencia interna del certificado TLS (TLS-E). Spec: agentic-guidelines/desarrollo-seguro/
-- public-audit-tls-certificate-forensics-v1.md («Persistencia interna»).
-- Solo uso interno: ninguna API, informe ni interfaz la lee. El escritor (ds_worker) solo inserta; el purgador
-- (ds_retention) solo ejecuta la función que borra filas caducadas. Los GRANT se conceden en el aprovisionamiento.

CREATE TABLE IF NOT EXISTS public.ds_tls_certificate_forensics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Trabajo de auditoría pública V2 cuya medición de red observó el certificado (migración 086).
  job_id uuid NOT NULL REFERENCES public.ds_public_audit_jobs(id) ON DELETE CASCADE,
  host text NOT NULL CHECK (length(host) BETWEEN 1 AND 256),
  observed_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  authorization_error_code text NOT NULL
    CHECK (authorization_error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  derived_category text NULL
    CHECK (derived_category IN ('expired', 'self_signed', 'hostname_mismatch', 'not_verifiable')),
  -- Conservación selectiva (decidido por el abogado, dictamen 32): CN y SAN solo si la hoja no cubre el host.
  host_certificate_relation text NOT NULL CHECK (host_certificate_relation IN ('covered', 'not_covered')),
  leaf_sha256 text NOT NULL
    CHECK (leaf_sha256 ~ '^[0-9A-F]{2}(:[0-9A-F]{2}){31}$'),
  leaf_common_name text NULL CHECK (leaf_common_name IS NULL OR length(leaf_common_name) BETWEEN 1 AND 256),
  leaf_subject_alt_names text[] NOT NULL CHECK (cardinality(leaf_subject_alt_names) <= 100),
  leaf_issuer_common_name text NULL
    CHECK (leaf_issuer_common_name IS NULL OR length(leaf_issuer_common_name) BETWEEN 1 AND 256),
  leaf_issuer_organization text NULL
    CHECK (leaf_issuer_organization IS NULL OR length(leaf_issuer_organization) BETWEEN 1 AND 256),
  leaf_valid_from timestamptz NULL,
  leaf_valid_to timestamptz NULL,
  chain_sha256 text[] NOT NULL
    CHECK (cardinality(chain_sha256) BETWEEN 1 AND 10 AND chain_sha256[1] = leaf_sha256),
  trust_store text NOT NULL CHECK (trust_store IN ('node_default_root_store', 'custom_ca_bundle')),
  CHECK (expires_at = observed_at + interval '2160 hours'),
  CHECK (host_certificate_relation = 'not_covered'
    OR (leaf_common_name IS NULL AND cardinality(leaf_subject_alt_names) = 0))
);

-- La migración se puede repetir, pero no adopta en silencio una tabla de una versión anterior de la rama.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ds_tls_certificate_forensics'::regclass AND contype = 'f'
      AND confrelid = 'public.ds_public_audit_jobs'::regclass
  ) THEN
    RAISE EXCEPTION 'tls_certificate_forensics_unexpected_shape';
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS ds_tls_certificate_forensics_expires_at
  ON public.ds_tls_certificate_forensics(expires_at);

-- Purga los registros caducados (expires_at <= p_now). Devuelve el número de filas eliminadas.
-- Es la única vía de borrado: ningún rol recibe DELETE sobre la tabla.
CREATE OR REPLACE FUNCTION public.ds_purge_tls_certificate_forensics_v1(p_now timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  deleted_rows integer;
BEGIN
  IF p_now IS NULL THEN
    RAISE EXCEPTION 'tls_certificate_forensics_purge_invalid';
  END IF;
  DELETE FROM public.ds_tls_certificate_forensics WHERE expires_at <= p_now;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  RETURN deleted_rows;
END;
$$;

REVOKE ALL ON TABLE public.ds_tls_certificate_forensics FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ds_purge_tls_certificate_forensics_v1(timestamptz) FROM PUBLIC;

-- El diagnóstico de transport-v1 añade a DS-TLS-01 la causa cerrada del fallo del certificado, que el contrato de core
-- ya declara. Sin esta regla, un análisis con certificado inválido no se puede completar. La vista pública no la expone.
DO $$
DECLARE
  function_definition text;
  updated_definition text;
BEGIN
  SELECT pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure)
  INTO function_definition;

  IF position('certificateFailureReason' IN function_definition) > 0 THEN
    RETURN;
  END IF;

  updated_definition := replace(function_definition,
    $old$WHEN 'hostnameMatches' THEN 'boolean'$old$,
    $new$WHEN 'hostnameMatches' THEN 'boolean'
        WHEN 'certificateFailureReason' THEN 'enum:expired,self_signed,hostname_mismatch,not_verifiable'$new$);

  IF updated_definition = function_definition
    OR position('certificateFailureReason' IN updated_definition) = 0 THEN
    RAISE EXCEPTION 'certificate_failure_reason_contract_extension_failed';
  END IF;

  EXECUTE updated_definition;
END;
$$;
