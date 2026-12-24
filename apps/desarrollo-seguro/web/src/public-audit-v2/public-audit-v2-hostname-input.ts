/**
 * Mapeo web del error de la política canónica V2 de hostname (core/hostname-policy).
 * Cada wrapper de la capa web conserva su propio código de error; este módulo solo
 * distingue los dos códigos propios (hostname_percent_encoding y hostname_reserved_suffix) del resto (invalid_input).
 */
const PERCENT_ENCODING_ERROR = "hostname_percent_encoding";
const RESERVED_SUFFIX_ERROR = "hostname_reserved_suffix";

export type PublicAuditV2HostnameInputCode = "invalid_input" | "hostname_percent_encoding" | "hostname_reserved_suffix";

export function hostnameInputErrorCode(error: unknown): PublicAuditV2HostnameInputCode {
  if (error instanceof Error && error.message === PERCENT_ENCODING_ERROR) return PERCENT_ENCODING_ERROR;
  if (error instanceof Error && error.message === RESERVED_SUFFIX_ERROR) return RESERVED_SUFFIX_ERROR;
  return "invalid_input";
}
