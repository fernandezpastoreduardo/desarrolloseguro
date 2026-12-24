/**
 * Evidencia interna de un certificado TLS no válido (TLS-E). Solo para uso interno: no forma parte de ningún contrato
 * publicado (API, informe, interfaz ni evidencias de V2). Ver agentic-guidelines/desarrollo-seguro/
 * public-audit-tls-certificate-forensics-v1.md.
 */

export const TLS_CERTIFICATE_FORENSICS_RETENTION_DAYS = 90;

const MAX_CHAIN_LENGTH = 10;
const MAX_SUBJECT_ALT_NAMES = 100;
const MAX_TEXT_LENGTH = 256;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const FINGERPRINT_PATTERN = /^[0-9A-F]{2}(?::[0-9A-F]{2}){31}$/u;
const ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/u;

export const TLS_CERTIFICATE_DERIVED_CATEGORIES_V1 = [
  "expired",
  "self_signed",
  "hostname_mismatch",
  "not_verifiable",
] as const;

export type TlsCertificateDerivedCategoryV1 = (typeof TLS_CERTIFICATE_DERIVED_CATEGORIES_V1)[number];

export const TLS_CERTIFICATE_TRUST_STORES_V1 = ["node_default_root_store", "custom_ca_bundle"] as const;

export type TlsCertificateTrustStoreV1 = (typeof TLS_CERTIFICATE_TRUST_STORES_V1)[number];

/** Relación entre el host examinado y la hoja: si sus nombres lo cubren o no. */
export const TLS_CERTIFICATE_HOST_RELATIONS_V1 = ["covered", "not_covered"] as const;

export type TlsCertificateHostRelationV1 = (typeof TLS_CERTIFICATE_HOST_RELATIONS_V1)[number];

export type TlsCertificateLeafFactsV1 = {
  /** SHA-256 fingerprint of the leaf certificate, `AA:BB:…`. */
  readonly sha256: string;
  /** Solo cuando la hoja no cubre el host examinado; si lo cubre, null (decidido por el abogado, dictamen 32). */
  readonly commonName: string | null;
  /** Entradas SAN `DNS:` tal como las devuelve Node; vacía si la hoja cubre el host examinado. */
  readonly subjectAltNames: readonly string[];
  readonly issuerCommonName: string | null;
  readonly issuerOrganization: string | null;
  readonly validFrom: string | null;
  readonly validTo: string | null;
};

export type TlsCertificateForensicsV1 = {
  readonly host: string;
  readonly observedAt: string;
  readonly expiresAt: string;
  /** Original Node verification code, never translated. */
  readonly authorizationErrorCode: string;
  /** Category derived from the code by a closed table; null when the code is not in that table. */
  readonly derivedCategory: TlsCertificateDerivedCategoryV1 | null;
  readonly hostCertificateRelation: TlsCertificateHostRelationV1;
  readonly leaf: TlsCertificateLeafFactsV1;
  /** Fingerprints of the chain as presented by the server, leaf first. */
  readonly chainSha256: readonly string[];
  readonly trustStore: TlsCertificateTrustStoreV1;
};

export type TlsCertificateForensicsInputV1 = Omit<TlsCertificateForensicsV1, "expiresAt">;

const TOP_LEVEL_FIELDS = [
  "host", "observedAt", "authorizationErrorCode", "derivedCategory", "hostCertificateRelation", "leaf",
  "chainSha256", "trustStore",
] as const;
const LEAF_FIELDS = [
  "sha256", "commonName", "subjectAltNames", "issuerCommonName", "issuerOrganization", "validFrom", "validTo",
] as const;

/**
 * Builds the minimal internal record. Anything outside the allowed set is rejected, malformed values throw a TypeError,
 * and nothing is defaulted: a missing fact must be decided by the caller, not invented here.
 */
export function buildTlsCertificateForensicsV1(input: TlsCertificateForensicsInputV1): TlsCertificateForensicsV1 {
  rejectUnexpectedFields(input, TOP_LEVEL_FIELDS, "record");
  rejectUnexpectedFields(input.leaf, LEAF_FIELDS, "leaf");
  const host = requireHost(input.host);
  const observedAt = requireIsoInstant(input.observedAt, "observedAt");
  const authorizationErrorCode = requireErrorCode(input.authorizationErrorCode);
  if (input.derivedCategory !== null && !TLS_CERTIFICATE_DERIVED_CATEGORIES_V1.includes(input.derivedCategory)) {
    throw new TypeError("derivedCategory is not in the closed category table");
  }
  if (!TLS_CERTIFICATE_HOST_RELATIONS_V1.includes(input.hostCertificateRelation)) {
    throw new TypeError("hostCertificateRelation is not in the closed relation table");
  }
  if (!TLS_CERTIFICATE_TRUST_STORES_V1.includes(input.trustStore)) {
    throw new TypeError("trustStore is not in the closed trust store table");
  }
  if (!Array.isArray(input.chainSha256) || input.chainSha256.length === 0 || input.chainSha256.length > MAX_CHAIN_LENGTH) {
    throw new TypeError(`chainSha256 must hold between 1 and ${MAX_CHAIN_LENGTH} fingerprints`);
  }
  const leaf = buildLeaf(input.leaf);
  if (input.chainSha256[0] !== leaf.sha256) {
    throw new TypeError("chainSha256 must start with the leaf fingerprint");
  }
  if (input.hostCertificateRelation === "covered" && (leaf.commonName !== null || leaf.subjectAltNames.length > 0)) {
    throw new TypeError("leaf names are not kept when the certificate covers the host");
  }
  return {
    host,
    observedAt,
    expiresAt: addDaysIso(observedAt, TLS_CERTIFICATE_FORENSICS_RETENTION_DAYS),
    authorizationErrorCode,
    derivedCategory: input.derivedCategory,
    hostCertificateRelation: input.hostCertificateRelation,
    leaf,
    chainSha256: input.chainSha256.map(requireFingerprint),
    trustStore: input.trustStore,
  };
}

/**
 * Motivo cerrado por el que un registro del canal no cumple la forma de entrada. Es el único dato que sale del punto
 * de descarte: nunca el valor ni el nombre del campo, para que el diagnóstico no lleve datos del certificado.
 */
export const TLS_CERTIFICATE_FORENSICS_WIRE_REJECTIONS_V1 = [
  "not_plain_object",
  "unexpected_field",
  "invalid_value",
] as const;

export type TlsCertificateForensicsWireRejectionV1 = (typeof TLS_CERTIFICATE_FORENSICS_WIRE_REJECTIONS_V1)[number];

export function isTlsCertificateForensicsWireRejectionV1(value: unknown): value is TlsCertificateForensicsWireRejectionV1 {
  return typeof value === "string" && (TLS_CERTIFICATE_FORENSICS_WIRE_REJECTIONS_V1 as readonly string[]).includes(value);
}

/** Error interno que lleva el motivo cerrado; sigue siendo un TypeError para quien solo quiera fallar. */
class TlsCertificateForensicsWireRejectedError extends TypeError {
  readonly rejection: TlsCertificateForensicsWireRejectionV1;

  constructor(rejection: TlsCertificateForensicsWireRejectionV1, message: string) {
    super(message);
    this.rejection = rejection;
  }
}

/**
 * Valida el registro que llega por el canal del ejecutor (broker → ejecutor → proceso de confianza). Solo admite la
 * forma de entrada: sin `jobId` (lo asigna el proceso de confianza) y sin `expiresAt` (lo deriva `buildTlsCertificate
 * ForensicsV1`). Cualquier otro valor se rechaza con TypeError; nunca se completa por defecto.
 */
export function parseTlsCertificateForensicsWireV1(value: unknown): TlsCertificateForensicsInputV1 {
  if (!isPlainRecord(value)) {
    throw new TlsCertificateForensicsWireRejectedError("not_plain_object", "forensic wire record must be a plain object");
  }
  const record = buildTlsCertificateForensicsV1(value as TlsCertificateForensicsInputV1);
  return {
    host: record.host,
    observedAt: record.observedAt,
    authorizationErrorCode: record.authorizationErrorCode,
    derivedCategory: record.derivedCategory,
    hostCertificateRelation: record.hostCertificateRelation,
    leaf: record.leaf,
    chainSha256: record.chainSha256,
    trustStore: record.trustStore,
  };
}

export type TlsCertificateForensicsWireReadV1 =
  | { readonly status: "accepted"; readonly record: TlsCertificateForensicsInputV1 }
  | { readonly status: "rejected"; readonly rejection: TlsCertificateForensicsWireRejectionV1 };

/**
 * Variante para los puntos de paso del canal: un registro que no cumple la forma estricta no tumba el análisis, pero
 * tampoco desaparece en silencio. Devuelve el motivo cerrado para que el proceso de confianza lo cuente; nunca el
 * contenido rechazado.
 */
export function readTlsCertificateForensicsWireV1(value: unknown): TlsCertificateForensicsWireReadV1 {
  try {
    return { status: "accepted", record: parseTlsCertificateForensicsWireV1(value) };
  } catch (error) {
    const rejection = error instanceof TlsCertificateForensicsWireRejectedError ? error.rejection : "invalid_value";
    return { status: "rejected", rejection };
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function buildLeaf(leaf: TlsCertificateLeafFactsV1): TlsCertificateLeafFactsV1 {
  if (!Array.isArray(leaf.subjectAltNames) || leaf.subjectAltNames.length > MAX_SUBJECT_ALT_NAMES) {
    throw new TypeError("leaf.subjectAltNames must be a list of at most 100 entries");
  }
  return {
    sha256: requireFingerprint(leaf.sha256),
    commonName: optionalText(leaf.commonName, "leaf.commonName"),
    subjectAltNames: leaf.subjectAltNames.map(requireDnsName),
    issuerCommonName: optionalText(leaf.issuerCommonName, "leaf.issuerCommonName"),
    issuerOrganization: optionalText(leaf.issuerOrganization, "leaf.issuerOrganization"),
    validFrom: optionalIsoInstant(leaf.validFrom, "leaf.validFrom"),
    validTo: optionalIsoInstant(leaf.validTo, "leaf.validTo"),
  };
}

function rejectUnexpectedFields(value: object, allowed: readonly string[], label: string): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new TlsCertificateForensicsWireRejectedError("unexpected_field", `unexpected field in ${label}`);
    }
  }
}

function requireFingerprint(value: unknown): string {
  if (typeof value !== "string" || !FINGERPRINT_PATTERN.test(value)) {
    throw new TypeError("fingerprint must be 32 uppercase hex bytes separated by colons");
  }
  return value;
}

function requireDnsName(value: unknown): string {
  const entry = requireText(value, "leaf.subjectAltNames entry");
  if (!entry.startsWith("DNS:")) throw new TypeError("leaf.subjectAltNames only keeps DNS names");
  return entry;
}

function requireHost(value: unknown): string {
  return requireText(value, "host");
}

function requireErrorCode(value: unknown): string {
  if (typeof value !== "string" || !ERROR_CODE_PATTERN.test(value)) {
    throw new TypeError("authorizationErrorCode must be an uppercase Node error code");
  }
  return value;
}

function requireText(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > MAX_TEXT_LENGTH) {
    throw new TypeError(`${field} must be a non-empty text of at most ${MAX_TEXT_LENGTH} characters`);
  }
  return value;
}

function optionalText(value: unknown, field: string): string | null {
  return value === null ? null : requireText(value, field);
}

function requireIsoInstant(value: unknown, field: string): string {
  if (typeof value !== "string") throw new TypeError(`${field} must be an ISO 8601 UTC instant`);
  const time = Date.parse(value);
  if (Number.isNaN(time) || new Date(time).toISOString() !== value) {
    throw new TypeError(`${field} must be an ISO 8601 UTC instant`);
  }
  return value;
}

function optionalIsoInstant(value: unknown, field: string): string | null {
  return value === null ? null : requireIsoInstant(value, field);
}

function addDaysIso(isoInstant: string, days: number): string {
  return new Date(Date.parse(isoInstant) + days * MS_PER_DAY).toISOString();
}
