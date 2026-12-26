import type {
  PublicAuditV2AfterReject,
  PublicAuditV2AfterRejectNonAppliedStatus,
  PublicAuditV2BrowserFailureCode,
} from "./public-audit-v2-browser-observation-types.js";
import { NAVIGATION_CAUSE_CODES, type NavigationCauseCode } from "./public-audit-v2-browser-navigation-cause.js";
import {
  isPublicAuditV2RejectAmbiguityDetail,
  type PublicAuditV2RejectAmbiguityDetail,
} from "./public-audit-v2-consent-reject-ambiguity.js";
import { isPublicAuditV2ResponseShape, type PublicAuditV2ResponseShape } from "./public-audit-v2-browser-response-shape.js";
import {
  isPublicAuditV2ControlActionCause,
  PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES,
  type PublicAuditV2ControlActionCause,
} from "./public-audit-v2-browser-observation-types.js";
import {
  PublicAuditV2BrowserContractError,
  PublicAuditV2BrowserRunFailedError,
  PUBLIC_AUDIT_V2_BROWSER_RUN_FAILURE_CODES,
  type PublicAuditV2BrowserRunFailureCode,
} from "./public-audit-v2-browser-run-contract.js";

/**
 * Diagnóstico interno de la observación V2 con navegador (W6). Es una lista cerrada de códigos: nunca contiene
 * texto libre, URLs ni valores. Viaja del cliente al procesador y de este al bucle del worker, que lo emite por su
 * canal de diagnóstico interno. No forma parte del informe publicado: el motivo público sigue siendo la causa de
 * captura cerrada de siempre.
 */

/** Códigos de transporte y de contrato entre el worker y el coordinador (además de los de ejecución). */
export const PUBLIC_AUDIT_V2_COORDINATOR_DIAGNOSTIC_CODES = [
  "coordinator_unreachable",
  "coordinator_socket_untrusted",
  "coordinator_request_aborted",
  "coordinator_response_too_large",
  "coordinator_response_invalid",
  "coordinator_response_progress_only",
  "contract_violation",
  "observation_unexpected_error",
  "network_baseline_missing",
  "proxy_connections_rejected",
] as const;

/**
 * Estado del paso de rechazo (`afterReject`) que no llegó al informe: uno por estado no aplicado y otro para la
 * lectura que no se pidió o no llegó a existir. Solo describe el estado; nunca textos, URLs ni valores.
 */
export const PUBLIC_AUDIT_V2_AFTER_REJECT_DIAGNOSTIC_CODES = [
  "after_reject_control_not_found",
  "after_reject_control_ambiguous",
  "after_reject_click_not_applied",
  "after_reject_click_uncertain",
  "after_reject_capture_failed",
  "after_reject_reading_failed",
  "after_reject_not_attempted",
] as const;

export type PublicAuditV2AfterRejectDiagnosticCode = (typeof PUBLIC_AUDIT_V2_AFTER_REJECT_DIAGNOSTIC_CODES)[number];

/**
 * Códigos del diagnóstico de la etapa de consentimiento (spec `public-audit-v2-consent-not-applicable.md`, sección 22.2).
 * Solo describen por qué la etapa no decidió o qué lectura faltó; nunca nombres de cookies, valores ni URLs.
 */
export const PUBLIC_AUDIT_V2_CONSENT_STAGE_DIAGNOSTIC_CODES = [
  "consent_storage_read_incomplete",
  "consent_policy_failed",
  "consent_observation_truncated",
  "consent_stage_input_invalid",
  "consent_stage_load_failed_without_failure_code",
  "consent_stage_load_observed_without_page_load",
  "consent_stage_unexpected_error",
] as const;

/**
 * Diagnóstico por rama de consentimiento (CUB2). `accept_withdraw_not_attempted`: la canalización V2 no ejecuta las
 * fases aceptadas ni retiradas; la rama queda sin alcanzar por construcción, no por un fallo del sitio.
 */
export const PUBLIC_AUDIT_V2_BRANCH_DIAGNOSTIC_CODES = ["accept_withdraw_not_attempted"] as const;

/**
 * INCREJ: motivo cerrado de un clic no aplicado o incierto (rechazo, aceptar o retirar). Un código por causa de la acción,
 * sin textos, etiquetas ni dominios. Se añade junto al código del estado; nunca lo sustituye.
 */
export const PUBLIC_AUDIT_V2_CONTROL_ACTION_DIAGNOSTIC_CODES = [
  "control_action_cancelled",
  "control_action_input_invalid",
  "control_action_capture_unavailable",
  "control_action_control_stale",
  "control_action_control_not_actionable",
  "control_action_outcome_uncertain",
] as const;

const CONTROL_ACTION_CODE: Record<PublicAuditV2ControlActionCause, (typeof PUBLIC_AUDIT_V2_CONTROL_ACTION_DIAGNOSTIC_CODES)[number]> = {
  consent_action_cancelled: "control_action_cancelled",
  consent_action_input_invalid: "control_action_input_invalid",
  consent_capture_unavailable: "control_action_capture_unavailable",
  consent_control_stale: "control_action_control_stale",
  consent_control_not_actionable: "control_action_control_not_actionable",
  consent_action_outcome_uncertain: "control_action_outcome_uncertain",
};

export const PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES = [
  ...PUBLIC_AUDIT_V2_COORDINATOR_DIAGNOSTIC_CODES,
  ...PUBLIC_AUDIT_V2_BROWSER_RUN_FAILURE_CODES,
  ...PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES,
  ...NAVIGATION_CAUSE_CODES,
  ...PUBLIC_AUDIT_V2_AFTER_REJECT_DIAGNOSTIC_CODES,
  ...PUBLIC_AUDIT_V2_CONSENT_STAGE_DIAGNOSTIC_CODES,
  ...PUBLIC_AUDIT_V2_BRANCH_DIAGNOSTIC_CODES,
  ...PUBLIC_AUDIT_V2_CONTROL_ACTION_DIAGNOSTIC_CODES,
] as const;

export type PublicAuditV2BrowserDiagnosticCode = (typeof PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES)[number];

export type PublicAuditV2BrowserDiagnostic = {
  /** Códigos únicos, en orden de aparición, de la lista cerrada. Nunca vacía. */
  codes: PublicAuditV2BrowserDiagnosticCode[];
  /** Solo con `coordinator_response_invalid` por salida no JSON: forma segura (sin contenido). */
  responseShape?: PublicAuditV2ResponseShape;
  /** Solo con `after_reject_control_ambiguous`: recuento y criterio cerrados de la ambigüedad (sin textos ni ids). */
  rejectAmbiguity?: PublicAuditV2RejectAmbiguityDetail;
};

const DIAGNOSTIC_CODE_SET: ReadonlySet<string> = new Set(PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES);

/**
 * Mensajes que el transporte del worker lanza sin contenido. Su traducción es una tabla explícita: un mensaje
 * desconocido no se convierte en "coordinador caído", sino en `observation_unexpected_error`.
 */
const TRANSPORT_MESSAGE_CODES: Readonly<Record<string, PublicAuditV2BrowserDiagnosticCode>> = {
  coordinator_unavailable: "coordinator_unreachable",
  coordinator_socket_untrusted: "coordinator_socket_untrusted",
  request_aborted: "coordinator_request_aborted",
  coordinator_response_too_large: "coordinator_response_too_large",
  coordinator_response_progress_only: "coordinator_response_progress_only",
};

/** Traduce cualquier error del cliente V2 a un diagnóstico cerrado. Los errores no previstos quedan explícitos. */
export function diagnoseBrowserObservationError(error: unknown): PublicAuditV2BrowserDiagnostic {
  if (error instanceof PublicAuditV2BrowserRunFailedError) return diagnosticOf(error.codes);
  if (error instanceof PublicAuditV2BrowserContractError) {
    const lead = error.direction === "output" ? "coordinator_response_invalid" : "contract_violation";
    const diagnostic = diagnosticOf([lead, ...error.issues]);
    return error.shape === undefined ? diagnostic : { ...diagnostic, responseShape: error.shape };
  }
  if (error instanceof Error && Object.hasOwn(TRANSPORT_MESSAGE_CODES, error.message)) {
    return diagnosticOf([TRANSPORT_MESSAGE_CODES[error.message]!]);
  }
  return diagnosticOf(["observation_unexpected_error"]);
}

/**
 * Diagnóstico de un fallo de navegador que la observación devuelve como resultado `failed`. La causa interna de la
 * navegación, si existe, se añade junto al código de fallo.
 */
export function diagnoseBrowserFailure(
  failureCode: PublicAuditV2BrowserFailureCode,
  navigationCauseCode?: NavigationCauseCode,
): PublicAuditV2BrowserDiagnostic {
  return diagnosticOf(navigationCauseCode === undefined ? [failureCode] : [failureCode, navigationCauseCode]);
}

/** Diagnóstico de un resultado de observación que no cumple la forma mínima (no es ni observed ni failed). */
export function diagnoseUnexpectedObservation(): PublicAuditV2BrowserDiagnostic {
  return diagnosticOf(["observation_unexpected_error"]);
}

/** La observación entra en el informe sin las estadísticas del proxy de egreso (ver `withUnverifiedEgress`). */
export function diagnoseEgressUnverified(rejected: boolean): PublicAuditV2BrowserDiagnostic {
  return { codes: [rejected ? "proxy_connections_rejected" : "proxy_stats_unavailable"] };
}

/** Diagnóstico de la ausencia de la línea base de red, cuando el navegador observó pero no hubo checkpoint de red. */
export function diagnoseNetworkBaselineMissing(): PublicAuditV2BrowserDiagnostic {
  return diagnosticOf(["network_baseline_missing"]);
}

/** Un código del paso de rechazo por cada estado no aplicado; la tabla completa obliga a cubrir todos. */
const AFTER_REJECT_STATUS_CODES: Record<PublicAuditV2AfterRejectNonAppliedStatus, PublicAuditV2AfterRejectDiagnosticCode> = {
  control_not_found: "after_reject_control_not_found",
  control_ambiguous: "after_reject_control_ambiguous",
  click_not_applied: "after_reject_click_not_applied",
  click_uncertain: "after_reject_click_uncertain",
  capture_failed: "after_reject_capture_failed",
  reading_failed: "after_reject_reading_failed",
};

/**
 * Diagnóstico del paso de rechazo cuando la lectura posterior no entró en el informe. `undefined` si quedó `applied`.
 * `afterReject` ausente significa que se pidió y no llegó: no se omite en silencio. Un estado fuera de la tabla
 * (imposible si el validador de la observación cumple su contrato) queda como fallo inesperado.
 */
export function diagnoseAfterRejectNotApplied(afterReject: PublicAuditV2AfterReject | undefined): PublicAuditV2BrowserDiagnostic | undefined {
  if (afterReject === undefined) return diagnosticOf(["after_reject_not_attempted"]);
  if (afterReject.status === "applied") return undefined;
  if (!Object.hasOwn(AFTER_REJECT_STATUS_CODES, afterReject.status)) return diagnoseUnexpectedObservation();
  const code = AFTER_REJECT_STATUS_CODES[afterReject.status as PublicAuditV2AfterRejectNonAppliedStatus];
  const ambiguity = (afterReject as { ambiguity?: unknown }).ambiguity;
  // El detalle solo acompaña a la ambigüedad y solo si es válido; un detalle inválido se descarta, no se inventa.
  if (code === "after_reject_control_ambiguous" && isPublicAuditV2RejectAmbiguityDetail(ambiguity)) {
    return { codes: [code], rejectAmbiguity: ambiguity };
  }
  // INCREJ: el motivo del clic, solo si es del vocabulario cerrado; un motivo inválido no se inventa ni se registra.
  const causeCode = (afterReject as { causeCode?: unknown }).causeCode;
  if ((code === "after_reject_click_not_applied" || code === "after_reject_click_uncertain") && isPublicAuditV2ControlActionCause(causeCode)) {
    return diagnosticOf([code, CONTROL_ACTION_CODE[causeCode]]);
  }
  return diagnosticOf([code]);
}

/**
 * INCREJ: diagnóstico del motivo cerrado de una acción de clic no aplicada o incierta. Lo usan el rechazo (vía su estado)
 * y aceptar o retirar (cuando su resultado no se aplique). Solo códigos del vocabulario cerrado.
 */
export function diagnoseControlActionNotApplied(cause: PublicAuditV2ControlActionCause): PublicAuditV2BrowserDiagnostic {
  return diagnosticOf([CONTROL_ACTION_CODE[cause]]);
}

/** Diagnóstico de la rama aceptar y retirar en la canalización V2: no se ejecuta, así que queda sin alcanzar. */
export function diagnoseAcceptWithdrawNotAttempted(): PublicAuditV2BrowserDiagnostic {
  return diagnosticOf(["accept_withdraw_not_attempted"]);
}

/** Valida un diagnóstico recibido por otra capa: objeto exacto, códigos únicos y cerrados, al menos uno. */
export function readPublicAuditV2BrowserDiagnostic(value: unknown): PublicAuditV2BrowserDiagnostic | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (!keys.every((key) => key === "codes" || key === "responseShape" || key === "rejectAmbiguity") || !Object.hasOwn(record, "codes")) return null;
  const codes = record.codes;
  if (!Array.isArray(codes) || codes.length === 0 || codes.length > DIAGNOSTIC_CODE_SET.size) return null;
  const unique = new Set(codes);
  if (unique.size !== codes.length) return null;
  if (!codes.every((code): code is PublicAuditV2BrowserDiagnosticCode => typeof code === "string" && DIAGNOSTIC_CODE_SET.has(code))) {
    return null;
  }
  if (Object.hasOwn(record, "rejectAmbiguity")) {
    // El detalle solo existe con la ambigüedad del control de rechazo, y debe ser válido.
    if (!codes.includes("after_reject_control_ambiguous") || !isPublicAuditV2RejectAmbiguityDetail(record.rejectAmbiguity)) return null;
    return { codes: [...codes] as PublicAuditV2BrowserDiagnosticCode[], rejectAmbiguity: record.rejectAmbiguity };
  }
  if (!Object.hasOwn(record, "responseShape")) return { codes: [...codes] as PublicAuditV2BrowserDiagnosticCode[] };
  // La forma solo existe con `coordinator_response_invalid`: cualquier otra combinación se rechaza.
  if (!codes.includes("coordinator_response_invalid") || !isPublicAuditV2ResponseShape(record.responseShape)) return null;
  return { codes: [...codes] as PublicAuditV2BrowserDiagnosticCode[], responseShape: record.responseShape };
}

function diagnosticOf(codes: readonly (PublicAuditV2BrowserDiagnosticCode | PublicAuditV2BrowserRunFailureCode)[]): PublicAuditV2BrowserDiagnostic {
  return { codes: [...new Set(codes)] as PublicAuditV2BrowserDiagnosticCode[] };
}
