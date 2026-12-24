import { TLS_PROBE_ERROR_CODES } from "./probe-error-codes.js";
import type { ScanCheckStatus } from "./scan-profile-contract-policy.js";

export const SCAN_FAILURE_DIAGNOSTIC_STAGES = [
  "volume_create", "volume_prepare", "broker_start", "broker_ready", "executor",
  "executor_container_cleanup", "broker_container_cleanup", "volume_cleanup",
  "privacy_browser_observation", "privacy_assessment", "cookie_legal_findings",
  "service_comparison", "first_entry_policy_access", "response_validation",
  "runtime_session_create", "executor_execution", "runtime_session_cleanup",
  "network_probe_collection", "evidence_sanitization", "public_policy_assessment",
  "result_assembly",
  "scan_runtime_executor", "processor_registry_assessment", "processor_auditor_read",
  "internal_audit_summary", "provider_catalog_initial_read", "provider_discovery_identity",
  "provider_discovery_record", "provider_document_discovery_mapping", "provider_document_catalog_record",
  "provider_catalog_refresh_read",
  "provider_documentation_assessment", "provider_comparison_merge", "provider_catalog_result_assembly",
] as const;

export const SCAN_FAILURE_DIAGNOSTIC_CODES = [
  "docker_runtime_command_failed", "docker_runtime_unavailable", "docker_command_timeout",
  "docker_command_output_too_large", "docker_daemon_unavailable", "docker_permission_denied",
  "docker_resource_in_use", "docker_removal_in_progress", "runtime_coordinator_unavailable",
  "runtime_coordinator_socket_untrusted", "executor_response_invalid", "executor_result_invalid",
  "executor_application_failed", "runtime_broker_process_error", "runtime_broker_process_exited",
  "runtime_broker_process_killed", "runtime_broker_container_start_failed",
  "runtime_broker_network_missing", "runtime_broker_image_unavailable",
  "runtime_broker_mount_invalid", "runtime_broker_container_runtime_failed",
  "runtime_broker_name_conflict",
  "runtime_broker_entrypoint_failed", "runtime_broker_application_failed",
  "runtime_broker_ready_timeout", "runtime_broker_ready_failed", "runtime_volume_create_failed",
  "runtime_volume_prepare_failed", "runtime_broker_start_failed", "runtime_cleanup_retry",
  "runtime_cleanup_failed", "runtime_execution_timeout", "executor_response_too_large",
  "provider_catalog_discovery_invalid", "provider_catalog_active_missing",
  "provider_catalog_provider_limit_exceeded", "provider_catalog_discovery_identity_conflict",
  "provider_catalog_discovery_evidence_conflict", "provider_catalog_discovery_fact_conflict",
  "provider_catalog_discovery_document_conflict", "provider_catalog_discovery_payload_invalid",
  "provider_catalog_discovery_conflict", "provider_catalog_discovery_version_collision",
  "invalid_provider_catalog_discovery", "provider_catalog_active_version_changed",
  "provider_catalog_provider_already_known", "provider_catalog_discovery_snapshot_mismatch",
  "invalid_provider_catalog_discovery_merge", "provider_catalog_discovery_provider_identity_invalid",
  "provider_catalog_discovery_merge_snapshot_mismatch", "provider_catalog_discovery_merge_document_mismatch",
  "provider_catalog_version_collision", "database_unique_constraint_failed",
  "database_check_constraint_failed", "scan_evidence_invalid",
  "privacy_browser_run_failed", "privacy_proxy_unavailable", "privacy_runtime_config_missing",
] as const;

export const SCAN_DIAGNOSTIC_PROBE_OPERATIONS = ["dns", "tls", "http-head", "http-get", "headers"] as const;
export const SCAN_DIAGNOSTIC_PROBE_CODES = [
  "dns_resolution_failed", "connection_failed", "broker_failed", "request_aborted",
  "request_timeout", "response_size_limit_exceeded", "https_request_failed", "http_request_failed",
  "invalid_http_response", "redirect_limit_exceeded", "redirect_origin_not_allowlisted",
  "redirect_path_not_allowlisted", "tls_certificate_invalid", "tls_handshake_failed",
  "transport_failed", "probe_unavailable", "empty_evidence",
] as const;

export type ScanFailureDiagnosticProbe = {
  operation: (typeof SCAN_DIAGNOSTIC_PROBE_OPERATIONS)[number];
  code: (typeof SCAN_DIAGNOSTIC_PROBE_CODES)[number];
};

export type ScanFailureDiagnosticCheck = {
  controlId: string;
  status: ScanCheckStatus;
  probeErrorCode: (typeof TLS_PROBE_ERROR_CODES)[number];
};

export type ScanFailureDiagnostic = {
  stage: (typeof SCAN_FAILURE_DIAGNOSTIC_STAGES)[number];
  code: (typeof SCAN_FAILURE_DIAGNOSTIC_CODES)[number];
  probeFailures?: ScanFailureDiagnosticProbe[];
  checkFailure?: ScanFailureDiagnosticCheck;
};

const ALLOWED_CHECK_IDS = new Set([
  "DS-DNS-01", "DS-TLS-01", "DS-TLS-02", "DS-HTTP-01", "DS-HDR-01",
  "DS-PRIV-01", "DS-PRIV-02", "DS-PRIV-03", "DS-PRIV-04", "DS-PRIV-05",
  "DS-PRIV-06", "DS-QUAL-01", "DS-QUAL-02",
]);

/** Parse an operational diagnosis without accepting arbitrary error text or payloads. */
export function parseScanFailureDiagnostic(value: unknown): ScanFailureDiagnostic | null {
  if (!isPlainRecord(value) || !SCAN_FAILURE_DIAGNOSTIC_STAGES.includes(value.stage as ScanFailureDiagnostic["stage"]) ||
    !SCAN_FAILURE_DIAGNOSTIC_CODES.includes(value.code as ScanFailureDiagnostic["code"])) return null;
  const parsed: ScanFailureDiagnostic = {
    stage: value.stage as ScanFailureDiagnostic["stage"],
    code: value.code as ScanFailureDiagnostic["code"],
  };
  if (value.probeFailures !== undefined) {
    if (!Array.isArray(value.probeFailures) || value.probeFailures.length < 1 || value.probeFailures.length > SCAN_DIAGNOSTIC_PROBE_OPERATIONS.length) return null;
    const seen = new Set<string>();
    const probeFailures: ScanFailureDiagnosticProbe[] = [];
    for (const item of value.probeFailures) {
      if (!isPlainRecord(item) || !SCAN_DIAGNOSTIC_PROBE_OPERATIONS.includes(item.operation as ScanFailureDiagnosticProbe["operation"]) ||
        !SCAN_DIAGNOSTIC_PROBE_CODES.includes(item.code as ScanFailureDiagnosticProbe["code"]) || seen.has(String(item.operation))) return null;
      seen.add(String(item.operation));
      probeFailures.push({ operation: item.operation as ScanFailureDiagnosticProbe["operation"], code: item.code as ScanFailureDiagnosticProbe["code"] });
    }
    parsed.probeFailures = probeFailures;
  }
  if (value.checkFailure !== undefined) {
    const check = value.checkFailure;
    if (!isPlainRecord(check) || Object.keys(check).length !== 3 ||
      !ALLOWED_CHECK_IDS.has(String(check.controlId)) ||
      !["pass", "fail", "unknown", "not_applicable"].includes(String(check.status)) ||
      !TLS_PROBE_ERROR_CODES.includes(check.probeErrorCode as (typeof TLS_PROBE_ERROR_CODES)[number])) return null;
    if (parsed.stage !== "result_assembly" || parsed.code !== "scan_evidence_invalid") return null;
    parsed.checkFailure = {
      controlId: check.controlId as string,
      status: check.status as ScanCheckStatus,
      probeErrorCode: check.probeErrorCode as (typeof TLS_PROBE_ERROR_CODES)[number],
    };
  }
  return parsed;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}
