import { ASSEMBLY_VALIDATOR_CODES_V2 } from "./public-audit-assembly-validator-codes-v2.js";
import { assemblyRejectionOf } from "./public-audit-assembly-rejection-v2.js";

/**
 * Resumen seguro de una excepción para diagnóstico del worker.
 * Sale un nombre de un conjunto cerrado y un mensaje solo si es uno de los códigos propios conocidos
 * (lista cerrada abajo). Cualquier otro mensaje —URLs, rutas, dominios, IPs, nombres o valores de cookies,
 * correos, texto libre— se sustituye por «redacted». Añadir un código exige añadirlo aquí con su prueba.
 */
const SAFE_ERROR_NAMES: ReadonlySet<string> = new Set([
  "Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "AggregateError",
]);

const KNOWN_OWN_MESSAGES: ReadonlySet<string> = new Set<string>([
  // Validadores del ensamblado V2 (lista generada, ver public-audit-assembly-validator-codes-v2.ts).
  ...ASSEMBLY_VALIDATOR_CODES_V2,
  // Coordinador y runtime Docker.
  "docker_command_timeout", "docker_runtime_command_failed", "docker_removal_in_progress",
  "docker_runtime_config_invalid", "executor_failed", "runtime_cleanup_failed", "runtime_coordinator_unavailable",
  "runtime_broker_ready_timeout", "runtime_broker_process_killed", "runtime_broker_container_start_failed",
  "runtime_broker_entrypoint_failed", "runtime_broker_application_failed", "runtime_broker_process_exited",
  "privacy_proxy_ready_timeout", "privacy_browser_request_empty", "privacy_browser_request_invalid",
  "privacy_browser_request_too_large",
  // Medición de accesibilidad.
  "accessibility_stage_deadline", "accessibility_navigation_without_response", "accessibility_too_many_elements",
  // Captura, observación y ensamblado.
  "request_aborted", "observation_aborted", "capture_observation_incomplete", "dom_describe_timeout",
  "dom_describe_shape_invalid", "public_audit_accessibility_tree_invalid", "public_audit_browser_resource_type_invalid",
  "public_audit_capture_bridge_frame_invalid", "public_audit_capture_bridge_session_state_invalid",
  "public_audit_capture_session_event_invalid", "public_audit_capture_session_child_closed",
  "public_audit_deterministic_baseline_source_invalid", "public_audit_failure_cause_invalid",
  "notice_load_failed_without_code", "notice_load_observed_without_page_load", "notice_snapshot_document_scope_invalid",
]);

export const SAFE_ERROR_REDACTED = "redacted";

export type SafeErrorSummary = {
  errorName: string;
  errorMessage: string;
};

export function safeErrorSummary(error: unknown): SafeErrorSummary {
  if (!(error instanceof Error)) return { errorName: "NonError", errorMessage: SAFE_ERROR_REDACTED };
  return {
    errorName: SAFE_ERROR_NAMES.has(error.name) ? error.name : "CustomError",
    errorMessage: KNOWN_OWN_MESSAGES.has(error.message) ? error.message : SAFE_ERROR_REDACTED,
  };
}

/** Línea JSON en stderr para un fallo capturado en una etapa; nunca lanza ni cambia el resultado del trabajo. */
export function writeSafeStageError(stage: "assembly" | "processor" | "accessibility", error: unknown): void {
  try {
    // Con un campo conocido que rechaza el validador, la línea lo nombra (ruta cerrada, nunca su valor).
    const { field } = assemblyRejectionOf(error);
    const validationField = field === "undetermined" ? {} : { validationField: field };
    process.stderr.write(`${JSON.stringify({ type: "public_audit_stage_error", stage, ...safeErrorSummary(error), ...validationField })}\n`);
  } catch {
    // El diagnóstico no debe cambiar el resultado del trabajo.
  }
}
