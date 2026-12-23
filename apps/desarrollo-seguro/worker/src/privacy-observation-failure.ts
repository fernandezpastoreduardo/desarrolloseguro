import { RUNTIME_DIAGNOSTIC_CODES, type RuntimeDiagnosticCode } from "./runtime-diagnostics.js";

/** Fase de la observación de privacidad con navegador en la que ocurrió un error (ver la especificación T6). */
export type PrivacyObservationPhase = "network_setup" | "browser_run" | "browser_output" | "proxy_stats";

/** Código de diagnóstico que describe la causa de un fallo de observación; nunca texto del error original. */
export type PrivacyObservationFailureCode = RuntimeDiagnosticCode;

/** Imágenes de navegador o de proxy de egreso sin configurar en el coordinador. */
export const PRIVACY_RUNTIME_IMAGES_MISSING = "privacy_runtime_images_missing";
/** Espera agotada a que el proxy de egreso anuncie que está listo. */
export const PRIVACY_PROXY_READY_TIMEOUT = "privacy_proxy_ready_timeout";
/** Cancelación de la petición por señal de aborto; no es un fallo de observación. */
export const REQUEST_ABORTED = "request_aborted";

const PHASE_FALLBACK_CODE: Record<PrivacyObservationPhase, PrivacyObservationFailureCode> = {
  network_setup: "privacy_proxy_unavailable",
  browser_run: "privacy_browser_run_failed",
  browser_output: "executor_response_invalid",
  proxy_stats: "privacy_proxy_unavailable",
};

/** True when the error is a cancellation that must propagate instead of becoming a diagnostic. */
export function isRequestAbortedError(error: unknown): boolean {
  return error instanceof Error && error.message === REQUEST_ABORTED;
}

/**
 * Traduce un error de la observación de privacidad a un código catalogado y seguro.
 * Un código ya catalogado se conserva; los errores conocidos tienen código propio; el resto se
 * clasifica por la fase en la que ocurrió. Nunca devuelve el mensaje original.
 */
export function classifyPrivacyObservationFailure(
  error: unknown,
  phase: PrivacyObservationPhase,
): PrivacyObservationFailureCode {
  const message = error instanceof Error ? error.message : "";
  if (RUNTIME_DIAGNOSTIC_CODES.includes(message as PrivacyObservationFailureCode)) {
    return message as PrivacyObservationFailureCode;
  }
  if (message === PRIVACY_RUNTIME_IMAGES_MISSING) return "privacy_runtime_config_missing";
  if (message === PRIVACY_PROXY_READY_TIMEOUT) return "privacy_proxy_unavailable";
  return PHASE_FALLBACK_CODE[phase];
}
