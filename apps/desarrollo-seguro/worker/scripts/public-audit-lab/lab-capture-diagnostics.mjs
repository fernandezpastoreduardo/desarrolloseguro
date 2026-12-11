import { Buffer } from "node:buffer";

const STAGES = new Set([
  "docker_cli_started",
  "docker_cli_exited",
  "docker_cli_spawn_failed",
  "shim_rejected",
]);
const SIGNALS = new Set(["SIGINT", "SIGTERM", "SIGHUP", "SIGKILL"]);
const STDERR_COMPONENTS = new Set(["nss", "capture_runtime", "playwright", "node_runtime", "docker_daemon", "unknown"]);
const STDERR_ERROR_TYPES = new Set(["error", "type_error", "range_error", "syntax_error", "reference_error", "system_error", "unknown"]);
const STDERR_FAILURE_KINDS = new Set([
  "module_not_found", "package_not_found", "unknown_file_extension", "invalid_argument",
  "stream_closed", "playwright_launch_failed", "none", "unknown",
]);
const MISSING_DEPENDENCIES = new Set([
  "core_package", "persistence_package", "parse5", "playwright", "playwright_core",
  "puppeteer_core", "lighthouse", "postgres_client", "capture_session_entrypoint", "other", "none", "unknown",
]);
const SAFE_CAPTURE_CODES = new Set([
  "docker_capture_child_exit",
  "lab_capture_nss_environment_invalid",
  "lab_capture_nss_certificate_invalid",
  "lab_capture_nss_bootstrap_failed",
  "lab_capture_nss_session_start_failed",
  "public_audit_capture_session_protocol_invalid",
  "public_audit_capture_session_command_invalid",
  "public_audit_capture_session_event_invalid",
  "public_audit_capture_session_open_failed",
  "public_audit_capture_session_browser_launch_failed",
  "public_audit_capture_session_browser_context_failed",
  "public_audit_capture_session_browser_page_failed",
  "public_audit_capture_session_cdp_attach_failed",
  "public_audit_capture_session_network_observer_start_failed",
  "public_audit_capture_session_cleanup_failed",
  "public_audit_capture_session_input_too_large",
  "public_audit_capture_session_frame_count_exceeded",
  "public_audit_capture_session_framing_invalid",
  "public_audit_capture_session_child_closed",
  "public_audit_capture_session_input_failed",
  "public_audit_capture_session_failed",
  "public_audit_capture_duplex_child_closed",
  "docker_network_missing",
  "docker_image_unavailable",
  "docker_container_name_conflict",
  "docker_permission_denied",
  "docker_mount_invalid",
  "docker_container_start_failed",
]);
const SAFE_LAB_DOCKER_CODES = new Set([
  "lab_docker_arguments_invalid",
  "lab_docker_binary_invalid",
  "lab_docker_capture_container_name_invalid",
  "lab_docker_capture_invocation_invalid",
  "lab_docker_capture_network_invalid",
  "lab_docker_capture_option_value_missing",
  "lab_docker_capture_runtime_options_invalid",
  "lab_docker_command_failed",
  "lab_docker_create_name_missing",
  "lab_docker_create_option_unsupported",
  "lab_docker_create_option_value_missing",
  "lab_docker_fixture_address_invalid",
  "lab_docker_global_option_unsupported",
  "lab_docker_global_option_value_missing",
  "lab_docker_image_scope_invalid",
  "lab_docker_lab_environment_override_forbidden",
  "lab_docker_lab_image_env_file_forbidden",
  "lab_docker_reserved_label_supplied",
  "lab_docker_run_id_invalid",
  "lab_docker_run_image_missing",
  "lab_docker_run_option_unsupported",
  "lab_docker_run_option_value_missing",
]);
const SAFE_DOCKER_CODE = /^docker_(?:permission_denied|daemon_unavailable|removal_in_progress|resource_in_use|runtime_command_failed)$/u;
const DOCKER_COMMANDS = new Set(["network", "run", "exec", "logs", "inspect", "rm", "stop", "other"]);
const MAX_DIAGNOSTIC_BYTES = 16 * 1024;

/** Parses only the fixed LAB diagnostic schema; all unrecognized bytes are discarded. */
export function parseLabCaptureDiagnostics(jsonLines) {
  if (typeof jsonLines !== "string" || Buffer.byteLength(jsonLines, "utf8") > MAX_DIAGNOSTIC_BYTES) return [];
  const records = [];
  for (const line of jsonLines.split("\n")) {
    if (line.length === 0) continue;
    let value;
    try { value = JSON.parse(line); } catch { continue; }
    const record = sanitizeRecord(value) ?? sanitizeCommandFailure(value);
    if (record) records.push(record);
  }
  return records;
}

/** Produces a report-safe failure event without forwarding the original error text. */
export function createLabCaptureFailureDiagnostic(error, records) {
  const message = error instanceof Error ? error.message : "";
  const causeCode = SAFE_CAPTURE_CODES.has(message) || SAFE_LAB_DOCKER_CODES.has(message) || SAFE_DOCKER_CODE.test(message)
    ? message
    : "public_audit_capture_session_failed";
  return Object.freeze({
    event: "lab_capture_session_failure",
    causeCode,
    docker: Array.isArray(records) ? records.filter(isSanitizedRecord).slice(-8) : [],
  });
}

function sanitizeRecord(value) {
  if (!isRecord(value) || Object.keys(value).length !== 11 ||
      value.event !== "lab_capture_docker_diagnostic" ||
      typeof value.stage !== "string" || !STAGES.has(value.stage) ||
      (value.exitCode !== null && !Number.isSafeInteger(value.exitCode)) ||
      (value.signal !== null && (typeof value.signal !== "string" || !SIGNALS.has(value.signal))) ||
      !Number.isSafeInteger(value.stdoutBytes) || value.stdoutBytes < 0 ||
      !Number.isSafeInteger(value.stderrBytes) || value.stderrBytes < 0 ||
      !STDERR_COMPONENTS.has(value.stderrComponent) ||
      !STDERR_ERROR_TYPES.has(value.stderrErrorType) ||
      !STDERR_FAILURE_KINDS.has(value.stderrFailureKind) ||
      !MISSING_DEPENDENCIES.has(value.missingDependency) ||
      (value.errorCode !== null && !isSafeErrorCode(value.errorCode))) return null;
  return Object.freeze({
    event: value.event,
    stage: value.stage,
    exitCode: value.exitCode,
    signal: value.signal,
    stdoutBytes: value.stdoutBytes,
    stderrBytes: value.stderrBytes,
    errorCode: value.errorCode,
    stderrComponent: value.stderrComponent,
    stderrErrorType: value.stderrErrorType,
    stderrFailureKind: value.stderrFailureKind,
    missingDependency: value.missingDependency,
  });
}

function sanitizeCommandFailure(value) {
  if (!isRecord(value) || Object.keys(value).length !== 3 ||
      value.event !== "lab_capture_docker_command_failure" ||
      typeof value.command !== "string" || !DOCKER_COMMANDS.has(value.command) ||
      typeof value.errorCode !== "string" || !SAFE_DOCKER_CODE.test(value.errorCode)) return null;
  return Object.freeze({
    event: value.event,
    command: value.command,
    errorCode: value.errorCode,
  });
}

function isSanitizedRecord(value) {
  return sanitizeRecord(value) !== null || sanitizeCommandFailure(value) !== null;
}

function isSafeErrorCode(value) {
  return typeof value === "string" && (SAFE_CAPTURE_CODES.has(value) ||
    SAFE_LAB_DOCKER_CODES.has(value) || SAFE_DOCKER_CODE.test(value));
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
