/**
 * Textos de la lista «Qué faltó para calcular la nota» (spec public-audit-v2-report-ui.md, P-5).
 * Literales aprobados por el dictamen 26-27-28 (2026-12-24, apartado 28.1). Lenguaje llano en el texto principal;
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

/** Causa llana (texto principal) por código público de causa. Literales del dictamen 26-27-28, apartado 28.1. */
export const BLOCKING_CAUSE_PLAIN: Readonly<Record<string, string>> = {
  consent_browser_navigation_blocked: "No se pudo completar la observación del consentimiento porque la navegación no pudo finalizar.",
  consent_browser_timeout: "No se pudo completar la observación del consentimiento porque se agotó el tiempo disponible.",
  consent_browser_network_failed: "No se pudo completar la observación del consentimiento debido a un error de red.",
  consent_browser_other_failure: "No se pudo completar la observación del consentimiento debido a otro fallo del navegador.",
  consent_observation_failed: "No se pudo completar la observación del consentimiento.",
  headers_dns_resolution_failed: "No se pudo resolver el nombre del servidor al solicitar las cabeceras.",
  headers_connection_failed: "No se pudo conectar con el servidor al solicitar las cabeceras.",
  headers_broker_failed: "La petición de cabeceras no se completó debido a un fallo de la infraestructura de salida de la auditoría.",
  headers_https_request_failed: "La petición segura mediante HTTPS no obtuvo una respuesta utilizable.",
  headers_http_request_failed: "La petición HTTP no obtuvo una respuesta utilizable.",
  headers_invalid_http_response: "La respuesta del servidor no tenía un formato que se pudiera leer.",
  headers_response_size_limit_exceeded: "La respuesta era más grande de lo que admite esta comprobación.",
  headers_redirect_limit_exceeded: "Se alcanzó el número máximo de redirecciones que sigue esta comprobación.",
  headers_redirect_origin_not_observed: "La comprobación no sigue una redirección a otro sitio.",
  headers_redirect_path_not_observed: "La comprobación no sigue una redirección a otra ruta.",
  headers_tls_certificate_invalid: "El certificado no pasó la validación al solicitar las cabeceras.",
  headers_tls_handshake_failed: "No se pudo establecer la conexión cifrada al solicitar las cabeceras.",
  headers_transport_failed: "La conexión no llegó a completar la petición de cabeceras.",
  headers_required_evidence_missing: "La respuesta no incluía todas las cabeceras que mide esta comprobación.",
  headers_redirect_response_not_attributable: "Las cabeceras recibidas correspondían a una redirección y no podían atribuirse a la página final.",
  headers_metadata_unavailable: "No se pudieron obtener las cabeceras de la página.",
};
