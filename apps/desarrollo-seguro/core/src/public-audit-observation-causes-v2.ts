/**
 * Causas públicas cerradas de la observación de cabeceras (spec `public-audit-v2-observation-causes.md`, sección 2).
 * Cada una corresponde a un código real de la sonda de cabeceras. La causa legacy `headers_metadata_unavailable` no
 * aparece aquí: se conserva en los validadores para informes ya publicados y solo se emite sin causa real conocida.
 */
export const PUBLIC_AUDIT_HEADERS_OBSERVATION_CAUSES_V2 = [
  "headers_dns_resolution_failed",
  "headers_connection_failed",
  "headers_broker_failed",
  "headers_https_request_failed",
  "headers_http_request_failed",
  "headers_invalid_http_response",
  "headers_response_size_limit_exceeded",
  "headers_redirect_limit_exceeded",
  "headers_redirect_origin_not_observed",
  "headers_redirect_path_not_observed",
  "headers_tls_certificate_invalid",
  "headers_tls_handshake_failed",
  "headers_transport_failed",
  "headers_required_evidence_missing",
  "headers_redirect_response_not_attributable",
] as const;

export type PublicAuditHeadersObservationCauseV2 = (typeof PUBLIC_AUDIT_HEADERS_OBSERVATION_CAUSES_V2)[number];

/** Causa legacy de cabeceras: se conserva para informes publicados y para filas sin causa real conocida. */
export const PUBLIC_AUDIT_HEADERS_LEGACY_CAUSE_V2 = "headers_metadata_unavailable" as const;
