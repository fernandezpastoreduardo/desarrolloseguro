import {
  parseScanFailureDiagnostic,
  SCAN_FAILURE_CODES,
  type ScanFailureCode,
  type ScanFailureDiagnostic,
} from "@desarrolloseguro/core";

export type ScanJobErrorCode =
  | "invalid_hostname"
  | "scan_check_coverage_incomplete"
  | "scan_check_duplicate"
  | "scan_check_invalid"
  | "scan_control_not_allowlisted"
  | "scan_evidence_invalid"
  | "scan_lease_lost"
  | "scan_profile_controls_incomplete"
  | "scan_profile_not_catalogued"
  | "scan_scope_not_allowlisted"
  | "scan_check_payload_not_allowlisted"
  | "scan_check_required_invalid"
  | "scan_check_severity_not_allowlisted"
  | "scan_check_summary_not_allowlisted"
  | "scan_check_limitation_not_allowlisted"
  | "scan_check_evidence_payload_not_allowlisted"
  | "scan_check_evidence_size_exceeded"
  | "scan_verdict_does_not_match_checks"
  | "invalid_scan_checks"
  | "invalid_scan_report"
  | "scan_run_insert_failed"
  | "worker_processing_failed";

const PROCESSING_ERROR_CODES: readonly ScanJobErrorCode[] = [
  "invalid_hostname",
  "scan_check_coverage_incomplete",
  "scan_check_duplicate",
  "scan_check_invalid",
  "scan_control_not_allowlisted",
  "scan_evidence_invalid",
  "scan_lease_lost",
  "scan_profile_controls_incomplete",
  "scan_profile_not_catalogued",
  "scan_scope_not_allowlisted",
  "scan_check_payload_not_allowlisted",
  "scan_check_required_invalid",
  "scan_check_severity_not_allowlisted",
  "scan_check_summary_not_allowlisted",
  "scan_check_limitation_not_allowlisted",
  "scan_check_evidence_payload_not_allowlisted",
  "scan_check_evidence_size_exceeded",
  "scan_verdict_does_not_match_checks",
  "invalid_scan_checks",
  "invalid_scan_report",
  "scan_run_insert_failed",
];

/** Returns the existing allowlisted processing code, never arbitrary error text. */
export function getProcessingErrorCode(error: unknown): ScanJobErrorCode {
  if (
    error instanceof Error &&
    PROCESSING_ERROR_CODES.includes(error.message as ScanJobErrorCode)
  ) {
    return error.message as ScanJobErrorCode;
  }
  return "worker_processing_failed";
}

/** Returns the existing allowlisted executor failure code or its safe fallback. */
export function getFailureCode(error: unknown): ScanFailureCode {
  if (
    error instanceof Error &&
    SCAN_FAILURE_CODES.includes(error.message as ScanFailureCode)
  ) {
    return error.message as ScanFailureCode;
  }
  return "executor_failed";
}

/** Reads only a valid public diagnostic attached by the runtime boundary. */
export function getFailureDiagnostic(error: unknown): ScanFailureDiagnostic {
  if (error instanceof Error && "scanFailureDiagnostic" in error) {
    const diagnostic = parseScanFailureDiagnostic(error.scanFailureDiagnostic);
    if (diagnostic) return diagnostic;
  }
  return { stage: "executor", code: "executor_application_failed" };
}

/** Uses the established post-execution fallback stage for an invalid diagnostic. */
export function getPostExecutionFailureDiagnostic(
  error: unknown,
  stage: "validate_result" | "persist_success",
): ScanFailureDiagnostic {
  if (error instanceof Error && "scanFailureDiagnostic" in error) {
    const diagnostic = parseScanFailureDiagnostic(error.scanFailureDiagnostic);
    if (diagnostic) return diagnostic;
  }
  return {
    stage: stage === "validate_result" ? "response_validation" : "result_assembly",
    code: "executor_application_failed",
  };
}
