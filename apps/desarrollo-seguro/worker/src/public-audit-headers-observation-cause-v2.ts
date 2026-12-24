import type { PublicAuditHeadersObservationCauseV2 } from "@desarrolloseguro/core";
import type { PinnedTransportErrorCode } from "./pinned-transport-error.js";

/** Códigos de transporte con causa de captura propia (`capture_timeout`): no tienen causa de cabeceras. */
type CaptureMappedProbeCode = "request_aborted" | "request_timeout";

/**
 * Causa pública de cabeceras por código real de la sonda (spec `public-audit-v2-observation-causes.md`, sección 2).
 * La tabla es exhaustiva sobre los códigos de transporte sin causa de captura propia: un código nuevo de
 * `PinnedTransportErrorCode` no compila hasta que se le asigne su causa.
 */
const HEADERS_CAUSE_BY_PROBE_CODE: Readonly<Record<
  Exclude<PinnedTransportErrorCode, CaptureMappedProbeCode> | "required_evidence_missing",
  PublicAuditHeadersObservationCauseV2
>> = {
  dns_resolution_failed: "headers_dns_resolution_failed",
  connection_failed: "headers_connection_failed",
  broker_failed: "headers_broker_failed",
  https_request_failed: "headers_https_request_failed",
  http_request_failed: "headers_http_request_failed",
  invalid_http_response: "headers_invalid_http_response",
  response_size_limit_exceeded: "headers_response_size_limit_exceeded",
  redirect_limit_exceeded: "headers_redirect_limit_exceeded",
  redirect_origin_not_allowlisted: "headers_redirect_origin_not_observed",
  redirect_path_not_allowlisted: "headers_redirect_path_not_observed",
  tls_certificate_invalid: "headers_tls_certificate_invalid",
  tls_handshake_failed: "headers_tls_handshake_failed",
  transport_failed: "headers_transport_failed",
  required_evidence_missing: "headers_required_evidence_missing",
};

/** Causa pública de un código de la sonda de cabeceras; `null` si el código no es una causa de cabeceras conocida. */
export function headersProbeCauseOf(code: string | null): PublicAuditHeadersObservationCauseV2 | null {
  return code !== null && Object.hasOwn(HEADERS_CAUSE_BY_PROBE_CODE, code)
    ? HEADERS_CAUSE_BY_PROBE_CODE[code as keyof typeof HEADERS_CAUSE_BY_PROBE_CODE]
    : null;
}
