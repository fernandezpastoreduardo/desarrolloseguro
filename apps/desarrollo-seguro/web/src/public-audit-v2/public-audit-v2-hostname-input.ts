/**
 * Mapeo web del error de la política canónica V2 de hostname (core/hostname-policy).
 * Cada wrapper de la capa web conserva su propio código de error; este módulo solo
 * distingue el rechazo de «%» (hostname_percent_encoding) del resto (invalid_input).
 */
const PERCENT_ENCODING_ERROR = "hostname_percent_encoding";

export type PublicAuditV2HostnameInputCode = "invalid_input" | "hostname_percent_encoding";

export function hostnameInputErrorCode(error: unknown): PublicAuditV2HostnameInputCode {
  return error instanceof Error && error.message === PERCENT_ENCODING_ERROR ? PERCENT_ENCODING_ERROR : "invalid_input";
}
