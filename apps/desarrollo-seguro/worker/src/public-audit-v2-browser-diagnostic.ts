import type { PublicAuditV2BrowserFailureCode } from "./public-audit-v2-browser-observation-types.js";
import { NAVIGATION_CAUSE_CODES, type NavigationCauseCode } from "./public-audit-v2-browser-navigation-cause.js";
import { PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES } from "./public-audit-v2-browser-observation-types.js";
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
  "contract_violation",
  "observation_unexpected_error",
  "network_baseline_missing",
] as const;

export const PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES = [
  ...PUBLIC_AUDIT_V2_COORDINATOR_DIAGNOSTIC_CODES,
  ...PUBLIC_AUDIT_V2_BROWSER_RUN_FAILURE_CODES,
  ...PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES,
  ...NAVIGATION_CAUSE_CODES,
] as const;

export type PublicAuditV2BrowserDiagnosticCode = (typeof PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES)[number];

export type PublicAuditV2BrowserDiagnostic = {
  /** Códigos únicos, en orden de aparición, de la lista cerrada. Nunca vacía. */
  codes: PublicAuditV2BrowserDiagnosticCode[];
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
};

/** Traduce cualquier error del cliente V2 a un diagnóstico cerrado. Los errores no previstos quedan explícitos. */
export function diagnoseBrowserObservationError(error: unknown): PublicAuditV2BrowserDiagnostic {
  if (error instanceof PublicAuditV2BrowserRunFailedError) return diagnosticOf(error.codes);
  if (error instanceof PublicAuditV2BrowserContractError) {
    const lead = error.direction === "output" ? "coordinator_response_invalid" : "contract_violation";
    return diagnosticOf([lead, ...error.issues]);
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

/** Diagnóstico de la ausencia de la línea base de red, cuando el navegador observó pero no hubo checkpoint de red. */
export function diagnoseNetworkBaselineMissing(): PublicAuditV2BrowserDiagnostic {
  return diagnosticOf(["network_baseline_missing"]);
}

/** Valida un diagnóstico recibido por otra capa: objeto exacto, códigos únicos y cerrados, al menos uno. */
export function readPublicAuditV2BrowserDiagnostic(value: unknown): PublicAuditV2BrowserDiagnostic | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== "codes") return null;
  const codes = (value as { codes: unknown }).codes;
  if (!Array.isArray(codes) || codes.length === 0 || codes.length > DIAGNOSTIC_CODE_SET.size) return null;
  const unique = new Set(codes);
  if (unique.size !== codes.length) return null;
  if (!codes.every((code): code is PublicAuditV2BrowserDiagnosticCode => typeof code === "string" && DIAGNOSTIC_CODE_SET.has(code))) {
    return null;
  }
  return { codes: [...codes] as PublicAuditV2BrowserDiagnosticCode[] };
}

function diagnosticOf(codes: readonly (PublicAuditV2BrowserDiagnosticCode | PublicAuditV2BrowserRunFailureCode)[]): PublicAuditV2BrowserDiagnostic {
  return { codes: [...new Set(codes)] as PublicAuditV2BrowserDiagnosticCode[] };
}
