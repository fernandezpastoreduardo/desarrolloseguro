-- Evidencia interna del certificado TLS (TLS-E). Spec: agentic-guidelines/desarrollo-seguro/
-- public-audit-tls-certificate-forensics-v1.md («Persistencia interna»).
-- Solo uso interno: ninguna API, informe ni interfaz la lee. El escritor (ds_worker) solo inserta; el purgador
-- (ds_retention) solo ejecuta la función que borra filas caducadas. Los GRANT se conceden en el aprovisionamiento.

CREATE TABLE public.ds_tls_certificate_forensics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Trabajo de escaneo que reclama y completa ScanJobProcessor (public.ds_scan_jobs, migración 001).
  job_id uuid NOT NULL REFERENCES public.ds_scan_jobs(id) ON DELETE CASCADE,
  host text NOT NULL CHECK (length(host) BETWEEN 1 AND 256),
  observed_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  authorization_error_code text NOT NULL
    CHECK (authorization_error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  derived_category text NULL
    CHECK (derived_category IN ('expired', 'self_signed', 'hostname_mismatch', 'not_verifiable')),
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
  CHECK (expires_at = observed_at + interval '2160 hours')
);

CREATE INDEX ds_tls_certificate_forensics_expires_at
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
