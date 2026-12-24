import type { Pool } from "pg";
import { buildTlsCertificateForensicsV1, type TlsCertificateForensicsV1 } from "@desarrolloseguro/core";

const JOB_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const INSERT_SQL = `INSERT INTO public.ds_tls_certificate_forensics (
  job_id, host, observed_at, expires_at, authorization_error_code, derived_category, leaf_sha256,
  leaf_common_name, leaf_subject_alt_names, leaf_issuer_common_name, leaf_issuer_organization,
  leaf_valid_from, leaf_valid_to, chain_sha256, trust_store, host_certificate_relation
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`;

/**
 * Escritor del registro interno de certificado TLS (TLS-E), ligado a un trabajo de auditoría. Solo ejecuta INSERT:
 * el rol de escritura no puede leer, actualizar ni borrar. Revalida el registro con el mismo constructor del core
 * y no rellena valores por defecto: un dato malformado provoca error explícito antes de tocar la base de datos.
 */
export class PostgresTlsCertificateForensicsStore {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async save(jobId: string, record: TlsCertificateForensicsV1): Promise<void> {
    if (typeof jobId !== "string" || !JOB_ID_PATTERN.test(jobId)) {
      throw new TypeError("tls_certificate_forensics_job_invalid");
    }
    const { expiresAt, ...input } = record;
    const checked = buildTlsCertificateForensicsV1(input);
    if (checked.expiresAt !== expiresAt) {
      throw new TypeError("tls_certificate_forensics_expiry_invalid");
    }
    await this.pool.query(INSERT_SQL, [
      jobId,
      checked.host,
      checked.observedAt,
      checked.expiresAt,
      checked.authorizationErrorCode,
      checked.derivedCategory,
      checked.leaf.sha256,
      checked.leaf.commonName,
      [...checked.leaf.subjectAltNames],
      checked.leaf.issuerCommonName,
      checked.leaf.issuerOrganization,
      checked.leaf.validFrom,
      checked.leaf.validTo,
      [...checked.chainSha256],
      checked.trustStore,
      checked.hostCertificateRelation,
    ]);
  }
}
