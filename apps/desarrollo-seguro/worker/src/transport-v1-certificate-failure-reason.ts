export const CERTIFICATE_FAILURE_REASONS = [
  "expired",
  "self_signed",
  "hostname_mismatch",
  "not_verifiable",
] as const;

export type CertificateFailureReason = (typeof CERTIFICATE_FAILURE_REASONS)[number];

const EXPIRED = new Set(["CERT_HAS_EXPIRED"]);
const SELF_SIGNED = new Set(["DEPTH_ZERO_SELF_SIGNED_CERT", "SELF_SIGNED_CERT_IN_CHAIN"]);
const HOSTNAME_MISMATCH = new Set(["ERR_TLS_CERT_ALTNAME_INVALID", "HOSTNAME_MISMATCH"]);
const NOT_VERIFIABLE = new Set([
  "CERT_NOT_YET_VALID",
  "CERT_REVOKED",
  "CERT_UNTRUSTED",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);

/**
 * Maps Node's TLS verification error code to a closed reason. Unknown or missing codes return
 * undefined: the cause is then not asserted instead of being guessed.
 */
export function classifyCertificateFailureReason(code: unknown): CertificateFailureReason | undefined {
  if (typeof code !== "string") return undefined;
  if (EXPIRED.has(code)) return "expired";
  if (SELF_SIGNED.has(code)) return "self_signed";
  if (HOSTNAME_MISMATCH.has(code)) return "hostname_mismatch";
  if (NOT_VERIFIABLE.has(code)) return "not_verifiable";
  return undefined;
}
