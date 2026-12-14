import { SCAN_FAILURE_CODES, type ScanFailureCode } from "@desarrolloseguro/core";
import { isSafeBrokerStartupFailure } from "./runtime-egress-lifecycle.js";
import {
  attachScanFailureDiagnostic,
  readScanFailureDiagnostic,
  RUNTIME_DIAGNOSTIC_CODES,
  type RuntimeDiagnosticCode,
  type RuntimeDiagnosticStage,
} from "./runtime-diagnostics.js";

export function withRuntimeFailureDiagnostic(
  error: unknown,
  stage: "service_comparison" | "first_entry_policy_access",
): Error {
  const failure = new Error(getRuntimeFailureCode(error), { cause: error });
  return attachScanFailureDiagnostic(failure, {
    type: "runtime_diagnostic",
    stage,
    code: "executor_application_failed",
  });
}

export function withRuntimeBoundaryDiagnostic(
  error: unknown,
  stage: "runtime_session_create" | "executor_execution" | "response_validation" | "runtime_session_cleanup",
  fallbackCode?: ScanFailureCode,
  diagnosticCode?: RuntimeDiagnosticCode,
): Error {
  if (error instanceof Error && error.message === "request_aborted") return error;
  const failure = new Error(fallbackCode ?? getRuntimeFailureCode(error), { cause: error });
  const existingDiagnostic = readScanFailureDiagnostic(error);
  return attachScanFailureDiagnostic(failure, existingDiagnostic ? {
    type: "runtime_diagnostic",
    ...existingDiagnostic,
  } : {
    type: "runtime_diagnostic",
    stage,
    code: diagnosticCode ?? (stage === "runtime_session_cleanup" ? "runtime_cleanup_failed" : "executor_application_failed"),
  });
}

export function runRuntimePhase<T>(
  stage: "service_comparison" | "first_entry_policy_access",
  operation: () => T,
): T {
  try {
    return operation();
  } catch (error) {
    throw withRuntimeFailureDiagnostic(error, stage);
  }
}

export function getRuntimeFailureCode(error: unknown): ScanFailureCode {
  const message = error instanceof Error ? error.message : "";
  if (SCAN_FAILURE_CODES.includes(message as ScanFailureCode)) {
    return message as ScanFailureCode;
  }
  if (isSafeBrokerStartupFailure(message)) return "broker_failed";
  if (message === "runtime_coordinator_unavailable") return "coordinator_unavailable";
  if (message === "runtime_coordinator_socket_untrusted") return "coordinator_socket_untrusted";
  if (message.startsWith("runtime_volume_") || message === "runtime_cleanup_failed") {
    return "runtime_volume_failed";
  }
  if (message.startsWith("runtime_broker_")) return "broker_failed";
  if (message.includes("egress")) return "egress_failed";
  if (message === "executor_response_invalid" || message === "executor_result_invalid") {
    return "transport_failed";
  }
  return "executor_failed";
}

export function getStartupDiagnosticStage(startupFailureCode: string): RuntimeDiagnosticStage {
  if (startupFailureCode === "runtime_volume_create_failed") return "volume_create";
  if (startupFailureCode === "runtime_volume_prepare_failed") return "volume_prepare";
  if (startupFailureCode === "runtime_broker_start_failed") return "broker_start";
  return "broker_ready";
}

export function getRuntimeDiagnosticCode(error: unknown): RuntimeDiagnosticCode {
  const message = error instanceof Error ? error.message : "";
  if (RUNTIME_DIAGNOSTIC_CODES.includes(message as RuntimeDiagnosticCode)) {
    return message as RuntimeDiagnosticCode;
  }
  return "docker_runtime_command_failed";
}
