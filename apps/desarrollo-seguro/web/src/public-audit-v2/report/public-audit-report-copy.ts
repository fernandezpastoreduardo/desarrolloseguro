import { rejectRequiresPayment } from "./blocks/notice-state.js";
import type { PublicAuditReport } from "./report-block.js";
import { PERFORMANCE_PARTIAL_COPY } from "../copy/performance-copy.js";
import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import { NO_NOTICE_CONDUCT_CODE, NO_NOTICE_CONDUCT_LABEL } from "../copy/no-notice-copy.js";

/** Provisional (RP-1): no califica el pago. */
const REJECT_REQUIRES_PAYMENT_LABEL =
  "En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo comprobar el comportamiento posterior.";

export const AUDIT_PHASES = ["before_consent", "rejected", "accepted", "withdrawn"] as const;

const STAGE_LABELS: Record<PublicAuditPublishedReportV1["timeline"][number]["stage"], string> = {
  target_resolution: "Resolución del destino",
  navigation: "Navegación pública",
  capture: "Captura de observaciones",
  consent: "Interacción de consentimiento",
  deterministic_checks: "Comprobaciones técnicas",
  luna_analysis: "Análisis asistido",
  persistence: "Validación y guardado del informe",
};

/** Literal del dictamen n.º 16, C4: no atribuye la carga incompleta a la web. */
const PAGE_LOAD_INCOMPLETE_LABEL =
  "No se pudo completar la observación de la carga de la página dentro del tiempo previsto para el análisis.";

const CAUSE_LABELS: Record<string, string> = {
  page_load_incomplete: PAGE_LOAD_INCOMPLETE_LABEL,
  consent_page_load_incomplete: PAGE_LOAD_INCOMPLETE_LABEL,
  dns_resolution_failed: "No se pudo resolver el DNS.",
  // Provisionales y pendientes del abogado (spec public-audit-v2-site-response).
  baseline_response_missing: "El sitio no entregó ninguna respuesta que se pudiera comprobar.",
  baseline_destination_unresolved: "No se pudo determinar la dirección final de la portada.",
  baseline_destinations_diverged: "Las comprobaciones llegaron a direcciones finales distintas.",
  baseline_source_unavailable: "Faltan datos de la respuesta del sitio para completar las comprobaciones técnicas.",
  connection_failed: "No se pudo establecer la conexión.",
  tls_certificate_invalid: "El certificado TLS no pasó la validación.",
  tls_handshake_failed: "Falló el inicio de la conexión TLS.",
  http_request_failed: "La solicitud HTTP no se completó.",
  invalid_http_response: "La respuesta HTTP no tenía un formato válido.",
  redirect_limit_exceeded: "Se alcanzó el límite de redirecciones.",
  redirect_origin_not_allowlisted: "La redirección quedó fuera del alcance permitido.",
  browser_runtime_unavailable: "El navegador de captura no estuvo disponible.",
  response_size_limit_exceeded: "La respuesta superó el límite de captura.",
  cross_origin_frame_unavailable: "No se pudo observar un iframe de otro origen.",
  consent_control_unavailable: "No se encontró un control de consentimiento utilizable.",
  essential_control_not_observed: "No se observó un control esencial.",
  evidence_sanitization_failed: "Fallo de saneamiento de evidencia.",
  source_unavailable: "Una fuente necesaria no estuvo disponible.",
  model_unavailable: "El análisis asistido no estuvo disponible.",
  analysis_timeout: "Se agotó el tiempo disponible para el análisis.",
  persistence_failed: "No se pudo validar o guardar el informe.",
  assisted_analysis_not_available: "El análisis asistido no forma parte de esta versión del informe y no afecta a la nota.",
  capture_observation_incomplete: "La observación de esta etapa no se completó: hay pasos que todavía no se han podido observar.",
  // CUB2 A (provisional, dictamen pendiente: CUB-4): la rama aceptar y retirar no se ejecuta en esta versión.
  accept_withdraw_not_executed_in_version: "No se ha ejecutado en esta versión.",
  capture_timeout: "La página no cargó dentro del tiempo disponible.",
  capture_protocol_failed: "El navegador de captura no pudo abrir o recorrer la página.",
  capture_budget_exceeded: "La observación superó los límites de peticiones o de tamaño y se detuvo.",
  assessment_incomplete: "La evaluación no pudo completarse con la evidencia disponible.",
  consent_browser_navigation_blocked: "El navegador no pudo cargar la página para la etapa de consentimiento porque la navegación no pudo finalizar.",
  consent_browser_timeout: "El navegador no pudo cargar la página para la etapa de consentimiento por tiempo agotado.",
  consent_browser_network_failed: "El navegador no pudo cargar la página para la etapa de consentimiento por un fallo de red.",
  consent_browser_other_failure: "El navegador no pudo cargar la página para la etapa de consentimiento por otro fallo del navegador.",
  consent_observation_failed: "La observación de la etapa de consentimiento no se completó.",
  headers_dns_resolution_failed: "La resolución DNS no devolvió direcciones para la sonda de cabeceras.",
  headers_connection_failed: "La conexión con el servidor no se estableció.",
  headers_broker_failed: "El intermediario de salida no completó la petición.",
  headers_https_request_failed: "La petición HTTPS no obtuvo respuesta utilizable.",
  headers_http_request_failed: "La petición HTTP no obtuvo respuesta utilizable.",
  headers_invalid_http_response: "La respuesta HTTP no tenía un formato válido.",
  headers_response_size_limit_exceeded: "La respuesta superó el límite de tamaño de la sonda.",
  headers_redirect_limit_exceeded: "La cadena de redirecciones superó el límite de la sonda.",
  headers_redirect_origin_not_observed: "La redirección apunta a un origen que la sonda no observa.",
  headers_redirect_path_not_observed: "La redirección apunta a una ruta que la sonda no observa.",
  headers_tls_certificate_invalid: "El certificado no superó la validación en la petición de cabeceras.",
  headers_tls_handshake_failed: "El establecimiento TLS no se completó en la petición de cabeceras.",
  headers_transport_failed: "El transporte no completó la petición de cabeceras.",
  headers_required_evidence_missing: "La respuesta no incluyó todas las cabeceras medidas.",
  headers_redirect_response_not_attributable: "Las cabeceras de una respuesta redirigida no se atribuyen a la redirección registrada.",
  headers_metadata_unavailable: "Los metadatos de cabeceras no estuvieron disponibles.",
};

const LIMITATION_LABELS: Record<PublicAuditPublishedReportV1["limitations"][number], string> = {
  no_real_submission: "No se realizaron envíos reales.",
  // Respuesta del sitio: provisionales y pendientes del abogado.
  site_without_ipv4: "El sitio solo tiene dirección IPv6 y el análisis necesita IPv4.",
  site_certificate_expired: "El certificado presentado durante la observación estaba caducado.",
  site_certificate_invalid: "El certificado del sitio no superó la validación.",
  site_redirect_loop: "La portada redirige en bucle o demasiadas veces.",
  site_access_denied: "La respuesta observada denegó el acceso a la portada (401 o 403).",
  site_server_error: "El sitio respondió con un error del servidor (5xx).",
  site_homepage_not_html: "La respuesta observada no era una página web HTML; por ejemplo, era un PDF descargable.",
  site_response_timeout: "La portada no respondió dentro del tiempo previsto para esta observación.",
  site_connection_interrupted: "La conexión con el sitio se interrumpió antes de completar la carga de la portada.",
  cross_origin_frame_unavailable: "Algunos iframes de otros orígenes pueden no haberse podido observar.",
  service_identity_unverified: "La identidad de algunos servicios no se pudo verificar.",
  jurisdiction_unverified: "La jurisdicción de algunos destinatarios no se pudo verificar.",
  robots_or_access_policy_blocked: "Una política de acceso limitó la observación.",
  target_rate_limit: "El sitio limitó la frecuencia de solicitudes.",
  browser_capability_missing: "El entorno de navegador no pudo observar todas las capacidades.",
  consent_state_unavailable: "Algún estado de consentimiento no estuvo disponible.",
  no_destructive_actions_performed: "No se realizaron acciones destructivas.",
  // Texto aprobado B5 (dictamen 40): comprobación fuera de versión, sin efecto en la nota.
  accept_withdraw_not_executed_in_version: "Esta comprobación no se ha ejecutado en esta versión del informe y no afecta a la nota.",
  // Texto aprobado B6 (dictamen 40): solo cuando hay dos candidatos a rechazar en el mismo gestor.
  consent_reject_control_ambiguous: "Se localizaron dos controles candidatos a rechazar dentro del mismo gestor de consentimiento, pero no fue posible determinar cuál expresaba el rechazo. No se realizó ninguna interacción y la comprobación queda no concluyente.",
  // INC56, provisionales y pendientes del abogado: búsqueda concluida. Ninguno acredita ausencia de aviso.
  consent_notice_not_located: "No se localizó un aviso de consentimiento durante la observación. Este resultado no acredita que el sitio carezca de aviso en otras rutas, ubicaciones o circunstancias.",
  consent_reject_option_not_located: "No se localizó una opción de rechazo en el aviso observado.",
  consent_reject_control_not_located:
    "No se localizó un control de rechazo en la primera capa del aviso. Este resultado no acredita que el sitio carezca de un aviso o control de rechazo en otras capas o ubicaciones.",
};

const LEGAL_CONDUCT_LABELS: Readonly<Record<string, string>> = {
  tracker_storage_without_consent: "Instalación observada de cookies o almacenamiento de seguimiento antes de cualquier elección de consentimiento",
  tracker_storage_after_reject: "Cookies o almacenamiento de seguimiento presentes tras rechazar el consentimiento",
  tracker_identifier_without_consent: "Acceso a información del equipo terminal y transmisión de un identificador de seguimiento antes de cualquier elección de consentimiento",
  tracker_identifier_after_reject: "Acceso a información del equipo terminal y transmisión de un identificador de seguimiento tras rechazar el consentimiento",
  [NO_NOTICE_CONDUCT_CODE]: NO_NOTICE_CONDUCT_LABEL,
};

const PHASE_LABELS: Record<(typeof AUDIT_PHASES)[number], string> = {
  before_consent: "Antes de elegir",
  rejected: "Tras rechazar",
  accepted: "Tras aceptar",
  withdrawn: "Tras retirar el consentimiento",
};

export function getStageLabel(stage: PublicAuditPublishedReportV1["timeline"][number]["stage"]): string {
  return STAGE_LABELS[stage];
}

export function getCauseLabel(code: string | null | undefined): string {
  return code ? CAUSE_LABELS[code] ?? "Causa técnica registrada." : "";
}

/** La limitación tal y como se entiende en este informe: si rechazar exige pagar, ese es el motivo y no que falte la opción. */
export function getReportLimitationLabel(report: PublicAuditReport, code: PublicAuditPublishedReportV1["limitations"][number]): string {
  return code === "consent_reject_option_not_located" && rejectRequiresPayment(report)
    ? REJECT_REQUIRES_PAYMENT_LABEL
    : getLimitationLabel(code);
}

export function getLimitationLabel(code: PublicAuditPublishedReportV1["limitations"][number]): string {
  return LIMITATION_LABELS[code];
}

export function getPhaseLabel(phase: (typeof AUDIT_PHASES)[number]): string {
  return PHASE_LABELS[phase];
}

export function getTimelineStateLabel(state: PublicAuditPublishedReportV1["timeline"][number]["state"]): string {
  return {
    complete: "Completada",
    incomplete: "Incompleta",
    failed: "Falló",
    skipped: "No ejecutada",
  }[state];
}

export function getOutcomeLabel(outcome: PublicAuditPublishedReportV1["observations"][number]["outcome"]): string {
  return {
    pass: "Sin incumplimiento observado",
    fail: "Observación con perjuicio",
    inconclusive: "Resultado no concluyente",
    not_observed: "No observado",
  }[outcome];
}

export function getDataCategoryLabel(category: PublicAuditPublishedReportV1["dataFlows"][number]["dataCategory"]): string {
  return {
    network_metadata: "Metadatos de red",
    cookie_identifier: "Identificador en cookie",
    storage_identifier: "Identificador en almacenamiento",
    form_field: "Campo de formulario sintético",
    websocket_payload: "Payload de WebSocket (contenido no publicado)",
    beacon_payload: "Payload de beacon (contenido no publicado)",
    unknown: "Categoría desconocida",
  }[category];
}

export function getEvidenceTypeLabel(type: PublicAuditPublishedReportV1["evidence"][number]["type"], attemptedOnly?: boolean): string {
  // Provisional (INT-4): no dice «transmitido» de un envío que el análisis bloqueó.
  if (type === "identifier_transmission" && attemptedOnly === true) {
    return "Identificador que la web intentó transmitir a un proveedor (envío bloqueado)";
  }
  return {
    network: "Solicitud de red",
    dns: "Resolución DNS",
    tls: "Conexión TLS",
    headers: "Comprobación de cabeceras",
    storage: "Almacenamiento del navegador",
    websocket: "WebSocket",
    send_beacon: "sendBeacon",
    iframe: "iframe",
    script: "Script",
    form: "Formulario sintético",
    consent: "Control de consentimiento",
    entity_attribution: "Atribución con fuente",
    transport_http_homepage: "Respuesta de la portada por HTTP",
    transport_hsts_policy: "Política HSTS del documento final",
    cookie: "Cookie",
    web_storage: "Almacenamiento web",
    third_party_request: "Petición a un tercero",
    identifier_measurement: "Medición de identificadores sin cookies",
    identifier_transmission: "Identificador transmitido a un proveedor (medido)",
    // Copy provisional: la presentación del bloque de rendimiento llegará con el rediseño.
    performance_measurement: "Medición de rendimiento (provisional)",
  }[type];
}

const IDENTIFIER_MEASUREMENT_STATUS_LABELS = {
  measured: "Medición completa",
  not_measured_budget: "Medición incompleta: se agotó el tiempo",
  not_measured_failed: "Medición incompleta: falló una prueba",
} as const;

/**
 * Línea neutra de una medición sin cookies con alguna prueba completada y la otra no. Si «almacenado» se completó, sus
 * proveedores siguen publicados y la línea solo dice que falta «repetido» (y al revés).
 */
const IDENTIFIER_MEASUREMENT_PARTIAL_LABELS = {
  stored: "Medición incompleta: la prueba de repetición no pudo completarse",
  repeated: "Medición incompleta: la prueba de almacenamiento no pudo completarse",
} as const;

/** Texto de una medición sin cookies según su estado y las pruebas completadas. Nunca contiene valores ni huellas. */
function getIdentifierMeasurementLabel(measurement: {
  status: keyof typeof IDENTIFIER_MEASUREMENT_STATUS_LABELS;
  completedProofs: readonly ("stored" | "repeated")[];
}): string {
  if (measurement.status === "measured") return IDENTIFIER_MEASUREMENT_STATUS_LABELS.measured;
  const stored = measurement.completedProofs.includes("stored");
  const repeated = measurement.completedProofs.includes("repeated");
  if (stored && !repeated) return IDENTIFIER_MEASUREMENT_PARTIAL_LABELS.stored;
  if (repeated && !stored) return IDENTIFIER_MEASUREMENT_PARTIAL_LABELS.repeated;
  return IDENTIFIER_MEASUREMENT_STATUS_LABELS[measurement.status];
}

/** Dato que identifica cada fila de evidencia: el host, o para la medición sin cookies, el proveedor o su estado. */
export function getEvidenceSubjectLabel(item: PublicAuditPublishedReportV1["evidence"][number]): string {
  if (item.type === "identifier_transmission") return item.providerId;
  if (item.type === "identifier_measurement") return getIdentifierMeasurementLabel(item);
  // La evidencia de rendimiento no tiene hostname: se identifica por perfil y estado (copy provisional).
  if (item.type === "performance_measurement") return `${PERFORMANCE_PROFILE_LABELS[item.profile]}: ${PERFORMANCE_STATUS_LABELS[item.status]}`;
  return item.hostname;
}

const PERFORMANCE_PROFILE_LABELS = { mobile: "Móvil", desktop: "Escritorio" } as const;
const PERFORMANCE_STATUS_LABELS = {
  measured: "medición completa",
  not_measured_budget: "medición incompleta: se agotó el presupuesto",
  not_measured_failed: "medición incompleta: falló la medición",
  measured_partial: PERFORMANCE_PARTIAL_COPY.evidenceStatus,
} as const;

/** Prueba que acredita una transmisión de identificador (C3b-2). Solo el tipo de prueba; nunca valores ni huellas. */
const IDENTIFIER_PROOF_LABELS: Readonly<Record<string, string>> = {
  stored: "Coincide con un valor almacenado en el dispositivo",
  repeated: "Se repite entre cargas y no aparece en un contexto limpio",
  both: "Coincide con un valor almacenado y además se repite entre cargas",
};

export function getIdentifierProofLabel(proof: string): string {
  return IDENTIFIER_PROOF_LABELS[proof] ?? "Prueba no catalogada en esta versión";
}

/** Provisional (INT-3): la misma conducta cuando el análisis bloqueó el envío. */
const ATTEMPTED_CONDUCT_LABELS: Readonly<Record<string, string>> = {
  tracker_identifier_after_reject: "Acceso a información del equipo terminal e intento de transmisión de un identificador de seguimiento tras rechazar el consentimiento",
};

export function getLegalConductLabel(code: string, attemptedOnly?: boolean): string {
  const attempted = attemptedOnly === true ? ATTEMPTED_CONDUCT_LABELS[code] : undefined;
  if (attempted !== undefined) return attempted;
  return LEGAL_CONDUCT_LABELS[code] ?? "Conducta no catalogada en esta versión";
}

export function getLegalActionRouteLabel(code: PublicAuditPublishedReportV1["legalConsequences"][number]["provisions"][number]["actionRouteCode"]): string {
  return {
    ex_officio_or_complaint: "De oficio o por denuncia; la denuncia no es requisito.",
    complaint: "Por denuncia.",
    administrative_procedure: "Procedimiento administrativo.",
    unknown: "Vía de actuación no determinada por la fuente.",
  }[code];
}

/** Etiqueta fija de la severidad del modelo: criterio interno del informe, nunca calificación legal. */
export const FINDING_SEVERITY_LABEL = "Severidad del informe (criterio interno)";

export function getFindingSeverityLabel(severity: PublicAuditPublishedReportV1["findings"][number]["severity"]): string {
  return {
    low: "Leve",
    moderate: "Moderada",
    grave: "Grave",
    critical: "Crítica",
  }[severity];
}

export function getCertaintyLabel(certainty: PublicAuditPublishedReportV1["findings"][number]["certainty"]): string {
  return {
    insufficient: "Evidencia insuficiente",
    possible: "Posible",
    probable: "Probable",
    confirmed: "Confirmada",
  }[certainty];
}

export function getRecipientObservationLabel(status: PublicAuditPublishedReportV1["recipientObservationStatus"]): string {
  return {
    observed: "Se observaron uno o más destinos de datos dentro de la cobertura indicada.",
    none_observed: "No se observaron destinos de datos dentro de la cobertura declarada; esto no demuestra que nunca existan transmisiones.",
    unknown: "No hay cobertura suficiente para determinar si hubo destinos de datos.",
  }[status];
}

export function getObservationStatusLabel(status: PublicAuditPublishedReportV1["observations"][number]["status"]): string {
  return {
    observed: "Observada",
    unknown: "Desconocida",
    failed: "Fallida",
  }[status];
}

export function getLimitationScopeLabel(limitation: PublicAuditPublishedReportV1["diagnostics"]["limitations"][number]): string {
  if (limitation.scope === "phase") return getPhaseLabel(limitation.phase);
  if (limitation.scope === "control") return `Control ${limitation.controlId}`;
  return "Toda la auditoría";
}

export function getLegalConditionLabel(code: PublicAuditPublishedReportV1["legalConsequences"][number]["provisions"][number]["sanction"]["conditionCodes"][number]): string {
  return {
    greater_of_fixed_or_turnover: "Se aplica la mayor cuantía entre importe fijo y porcentaje de facturación.",
    turnover_based: "La cuantía depende de la facturación.",
    subject_to_national_law: "La cuantía depende de la legislación nacional.",
    case_specific_factors: "La cuantía depende de circunstancias del caso.",
    not_specified_in_source: "La fuente no especifica la condición de cuantía.",
  }[code];
}

export function formatAuditDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Fecha no disponible";
  return new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(date);
}

/** La misma fecha y hora que `formatAuditDate`, por separado. */
export function formatAuditDateParts(value: string): { date: string; time: string } {
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return { date: "Fecha no disponible", time: "" };
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-ES", { ...options, timeZone: "UTC" }).format(instant);
  return { date: format({ dateStyle: "medium" }), time: format({ timeStyle: "short" }) };
}
