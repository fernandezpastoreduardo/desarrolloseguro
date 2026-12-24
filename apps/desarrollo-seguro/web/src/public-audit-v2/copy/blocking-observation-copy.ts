/**
 * Textos de la lista «Qué faltó para calcular la nota» (spec public-audit-v2-report-ui.md, P-5).
 * PROVISIONAL: pendiente del abogado (textos-a-comprobar-por-el-abogado.md). Lenguaje llano en el texto principal;
 * el rótulo técnico va en el plegable. Ninguna causa atribuye culpa al sitio auditado.
 */
export const BLOCKING_OBSERVATION_COPY = {
  heading: "Qué faltó para calcular la nota",
  listLabel: "Observaciones esenciales no completadas",
  technicalSummary: "Ver el detalle técnico de cada causa",
  /** Respaldo seguro: causa no reconocida; nunca se muestra el código crudo como texto principal. */
  unknownPlain: "No se pudo completar esta comprobación.",
  unknownTechnical: "Causa registrada sin rótulo en esta versión del informe.",
  genericControlLabel: "Otra comprobación esencial",
} as const;

export const BLOCKING_CONTROL_LABELS: Readonly<Record<string, string>> = {
  "DS-CONSENT-01": "Consentimiento",
  "DS-HDR-01": "Cabeceras de seguridad",
};

/** Causa llana (texto principal) por código público de causa. */
export const BLOCKING_CAUSE_PLAIN: Readonly<Record<string, string>> = {
  consent_browser_navigation_blocked: "El navegador de la auditoría no pudo cargar la página porque la navegación fue bloqueada.",
  consent_browser_timeout: "El navegador de la auditoría no pudo cargar la página: se agotó el tiempo disponible.",
  consent_browser_network_failed: "El navegador de la auditoría no pudo cargar la página por un fallo de red.",
  consent_browser_other_failure: "El navegador de la auditoría no pudo cargar la página por otro fallo del navegador.",
  consent_observation_failed: "No se pudo completar la observación del consentimiento.",
  headers_dns_resolution_failed: "No se encontró el servidor al pedir las cabeceras.",
  headers_connection_failed: "No se pudo conectar con el servidor al pedir las cabeceras.",
  headers_broker_failed: "La petición de cabeceras no se completó por un fallo de la infraestructura de salida de la auditoría.",
  headers_https_request_failed: "La petición segura (HTTPS) no obtuvo una respuesta utilizable.",
  headers_http_request_failed: "La petición HTTP no obtuvo una respuesta utilizable.",
  headers_invalid_http_response: "La respuesta del servidor no tenía un formato que se pudiera leer.",
  headers_response_size_limit_exceeded: "La respuesta era más grande de lo que admite esta comprobación.",
  headers_redirect_limit_exceeded: "Había más redirecciones seguidas de las que esta comprobación sigue.",
  headers_redirect_origin_not_observed: "La página redirige a otro sitio que esta comprobación no sigue.",
  headers_redirect_path_not_observed: "La página redirige a otra ruta que esta comprobación no sigue.",
  headers_tls_certificate_invalid: "El certificado no pasó la validación al pedir las cabeceras.",
  headers_tls_handshake_failed: "No se pudo establecer la conexión cifrada al pedir las cabeceras.",
  headers_transport_failed: "La conexión no llegó a completar la petición de cabeceras.",
  headers_required_evidence_missing: "La respuesta no incluía todas las cabeceras que se miden.",
  headers_redirect_response_not_attributable: "Las cabeceras recibidas eran de una redirección y no se pueden atribuir a la página final.",
  headers_metadata_unavailable: "No se pudieron obtener las cabeceras de la página.",
};
