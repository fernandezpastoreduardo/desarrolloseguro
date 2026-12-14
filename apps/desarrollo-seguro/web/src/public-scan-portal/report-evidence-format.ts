export const EVIDENCE_LABELS: Record<string, string> = {
  addressClass: "Tipo de dirección", aRecordCount: "Direcciones IPv4 encontradas", aaaaRecordCount: "Direcciones IPv6 encontradas",
  protocol: "Protocolo TLS negociado", certificateValid: "Certificado válido", hostnameMatches: "Certificado para este dominio",
  tls10Accepted: "TLS 1.0 aceptado (versión obsoleta)", tls11Accepted: "TLS 1.1 aceptado (versión obsoleta)", tls12Accepted: "TLS 1.2 aceptado", tls13Accepted: "TLS 1.3 aceptado",
  tls10ProbeError: "Resultado de la prueba TLS 1.0", tls11ProbeError: "Resultado de la prueba TLS 1.1", tls12ProbeError: "Resultado de la prueba TLS 1.2", tls13ProbeError: "Resultado de la prueba TLS 1.3",
  statusCode: "Código de respuesta HTTP", redirectedToHttps: "Redirige a conexión segura", finalScheme: "Conexión final",
  hsts: "Fuerza conexiones seguras futuras (HSTS)", nosniff: "Evita interpretar archivos con un tipo distinto",
  frameProtection: "Protección frente a inserción en marcos", referrerPolicy: "Limita información enviada al salir del sitio",
  csp: "Política que restringe contenido cargado (CSP)", inspected: "Respuesta inspeccionada", cookieCount: "Cookies en la primera respuesta",
  insecureCookieCount: "Cookies sin atributo Secure", catalogMatchCount: "Coincidencias con cookies conocidas", consentPromptDetected: "Aviso de consentimiento detectado",
  thirdPartyResourceReferences: "Referencias a recursos de terceros en el HTML", knownTrackingResourceReferences: "Referencias a rastreadores conocidos",
  browserObservationComplete: "Observación del navegador completa", browserCookieCount: "Cookies visibles en Chromium antes de elegir",
  browserInsecureCookieCount: "Cookies observadas sin atributo Secure", browserCatalogMatchCount: "Cookies que coinciden con el catálogo local",
  browserThirdPartyRequestCount: "Solicitudes a terceros iniciadas antes de elegir",
  browserKnownTrackingRequestCount: "Solicitudes a rastreadores conocidos",
  browserBlockedTrackingRequestCount: "Intentos a rastreadores bloqueados por el auditor",
  browserTrackingResponseCount: "Solicitudes a rastreadores con respuesta recibida",
  policyLanguageCatalogVersion: "Catálogo local de información pública",
  responseTimeMs: "Tiempo de respuesta inicial", responseBytes: "Tamaño recibido de la página",
  probeErrorCode: "Código de error de sonda",
  mobileFcpMs: "Móvil · FCP", mobileSpeedIndexMs: "Móvil · Speed Index", mobileLcpMs: "Móvil · LCP", mobileClsMilli: "Móvil · CLS",
  mobileScoreModelVersion: "Móvil · modelo de puntuación",
  mobileTbtMs: "Móvil · TBT", mobileTtfbMs: "Móvil · TTFB", mobileTransferBytes: "Móvil · Datos transferidos",
  mobileScore: "Móvil · puntuación", desktopFcpMs: "Escritorio · FCP", desktopLcpMs: "Escritorio · LCP",
  desktopClsMilli: "Escritorio · CLS", desktopTbtMs: "Escritorio · TBT", desktopTtfbMs: "Escritorio · TTFB",
  desktopTransferBytes: "Escritorio · Datos transferidos", desktopScore: "Escritorio · puntuación",
  mobileDiagnosticCode: "Móvil · causa de medición incompleta", mobileMissingMetricsMask: "Móvil · métricas ausentes",
  desktopDiagnosticCode: "Escritorio · causa de medición incompleta", desktopMissingMetricsMask: "Escritorio · métricas ausentes",
};

export function getEvidenceLabel(key: string): string {
  return EVIDENCE_LABELS[key] ?? key;
}

export function formatByteCount(value: number): string {
  if (value < 1_000) return `${value} bytes`;
  return `${(value / 1_000).toFixed(1)} kB`;
}

export function formatEvidenceValue(value: string | number | boolean, key: string): string {
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (typeof value === "number") {
    if (key === "responseTimeMs") return `${value} ms`;
    if (key === "responseBytes") return `${new Intl.NumberFormat("es-ES").format(value)} bytes`;
    if (["mobileFcpMs", "mobileSpeedIndexMs", "mobileLcpMs", "mobileTbtMs", "mobileTtfbMs", "desktopFcpMs", "desktopLcpMs", "desktopTbtMs", "desktopTtfbMs"].includes(key)) return `${value} ms`;
    if (key === "mobileClsMilli" || key === "desktopClsMilli") return new Intl.NumberFormat("es-ES", { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(value / 1_000);
    if (key === "mobileTransferBytes" || key === "desktopTransferBytes") return `${new Intl.NumberFormat("es-ES").format(value)} bytes (${formatByteCount(value)})`;
    if (key === "mobileScore" || key === "desktopScore") return `${value}/100`;
    if (key.endsWith("MissingMetricsMask")) {
      const metricLabels = ["FCP", "Speed Index", "LCP", "CLS", "TBT", "TTFB", "datos transferidos", "puntuación"];
      const missing = metricLabels.filter((_, index) => (value & (1 << index)) !== 0);
      return missing.length ? missing.join(", ") : "ninguna";
    }
    if (key.endsWith("DiagnosticCode")) {
      const labels: Record<number | string, string> = {
        observation_budget_exhausted: "presupuesto de observación agotado",
        observation_stopped_early: "observación detenida antes de tiempo",
        request_budget_exceeded: "límite de solicitudes alcanzado",
        required_measurement_missing: "faltan mediciones obligatorias",
        browser_timeout: "tiempo de espera de Chromium agotado",
        browser_observation_error: "error de observación de Chromium",
      };
      return labels[value] ?? value;
    }
    return String(value);
  }
  const labels: Record<string, string> = {
    public: "Pública", private: "Privada", reserved: "Reservada", unresolved: "Sin resolver",
    "TLSv1.2": "TLS 1.2", "TLSv1.3": "TLS 1.3", http: "HTTP", https: "HTTPS",
    dns_resolution_failed: "No se pudo resolver el dominio", connection_failed: "No se pudo completar la conexión",
    broker_failed: "El servicio de medición no respondió", request_aborted: "Prueba interrumpida",
    request_timeout: "Tiempo de espera agotado", response_size_limit_exceeded: "Respuesta mayor al límite permitido",
    https_request_failed: "Falló la solicitud HTTPS", http_request_failed: "Falló la solicitud de prueba",
    invalid_http_response: "Respuesta no válida", redirect_limit_exceeded: "Demasiadas redirecciones",
    redirect_origin_not_allowlisted: "Redirección fuera del dominio permitido", redirect_path_not_allowlisted: "Redirección fuera de la ruta permitida",
    tls_certificate_invalid: "Certificado no válido", tls_handshake_failed: "El servidor rechazó el cifrado",
    transport_failed: "Error de transporte",
  };
  if (key === "probeErrorCode" && labels[value]) {
    return `${value} — ${labels[value]}`;
  }
  return labels[value] ?? value;
}
