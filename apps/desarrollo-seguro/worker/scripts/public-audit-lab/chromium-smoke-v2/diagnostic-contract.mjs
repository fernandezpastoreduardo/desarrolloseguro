const STAGES = new Set(["certificates", "nss", "proxy", "tls_positive", "tls_untrusted", "tls_san", "adapter_cdp", "egress", "topology", "sentinel", "cleanup", "fixture", "playwright_bundle", "browser_setup", "browser", "base_image", "image_build"]);
const CODES = new Set(["accepted", "rejected", "ca_valid", "nss_imported", "nss_import_failed", "proxy_allowed", "proxy_denied", "proxy_ready", "proxy_unavailable", "fixture_ready", "fixture_unavailable", "redirect_302_final_200", "adapter_cdp_redirect_observed", "adapter_cdp_observation_failed", "adapter_cdp_cleanup_failed", "tls_untrusted_ca", "tls_hostname_mismatch", "egress_blocked", "topology_valid", "network_plan_invalid", "container_identity_invalid", "fixture_membership_invalid", "proxy_membership_invalid", "proxy_bind_invalid", "browser_membership_invalid", "published_ports_detected", "container_lifecycle_invalid", "image_ownership_invalid", "sentinel_survived", "cleanup_complete", "playwright_bundle_verified", "playwright_bundle_invalid", "playwright_bundle_manifest_invalid", "playwright_bundle_import_invalid", "playwright_bundle_package_resolution_invalid", "playwright_bundle_package_version_invalid", "playwright_bundle_package_hash_invalid", "playwright_bundle_verification_invalid", "base_image_missing", "image_build_timeout", "image_build_output_limit", "image_build_dependency_unavailable", "image_build_context_invalid", "image_build_os_packages_failed", "image_build_playwright_manifest_invalid", "image_build_playwright_import_invalid", "image_build_playwright_resolution_invalid", "image_build_playwright_version_invalid", "image_build_playwright_hash_invalid", "image_build_playwright_verification_failed", "image_build_adapter_verification_failed", "image_build_adapter_manifest_invalid", "image_build_adapter_script_invalid", "image_build_adapter_worker_bundle_invalid", "image_build_adapter_core_bundle_invalid", "image_build_adapter_import_failed", "image_build_playwright_bundle_invalid", "image_build_resource_exhausted", "image_build_failed", "container_mount_failed", "container_user_invalid", "container_runtime_failed", "container_shim_failed", "container_permission_denied", "container_operation_not_permitted", "container_read_only_filesystem", "container_network_failed", "container_entrypoint_invalid", "container_command_failed", "container_lifecycle_invalid", "container_command_timeout", "container_output_limit", "resource_cleanup_failed", "sentinel_cleanup_failed", "context_cleanup_failed", "certificates_cleanup_failed", "scenario_plan_failed", "launch_plan_failed", "nss_plan_failed", "nss_home_create_failed", "adapter_start_failed", "adapter_navigation_failed", "adapter_snapshot_error", "adapter_snapshot_identity_invalid", "adapter_snapshot_documents_invalid", "adapter_snapshot_document_sequence_invalid", "adapter_snapshot_final_document_invalid", "adapter_snapshot_redirect_invalid", "adapter_snapshot_connection_sequence_invalid", "adapter_snapshot_tls_connection_mismatch", "adapter_snapshot_tls_invalid", "adapter_snapshot_coverage_incomplete", "adapter_snapshot_navigation_incomplete", "adapter_snapshot_headers_invalid", "adapter_snapshot_sensitive_data_detected", "adapter_snapshot_sanitization_failed", "adapter_cleanup_failed", "browser_context_failed", "capture_job_failed", "browser_start_failed", "browser_container_create_failed", "browser_container_start_failed", "browser_container_wait_failed", "browser_process_failed", "browser_output_empty", "browser_output_json_invalid", "browser_diagnostic_schema_invalid", "browser_observations_incomplete", "browser_output_invalid", "browser_launch_failed", "browser_sandbox_unavailable", "browser_executable_missing", "browser_profile_permission_denied", "browser_shared_library_missing", "browser_resource_exhausted", "browser_process_start_failed", "browser_target_closed", "browser_launch_timeout", "browser_launch_arguments_invalid", "browser_context_failed", "capture_failed"]);
const PROCESS_EXIT_CLASSES = new Set(["0", "permission_denied", "command_not_found", "aborted", "killed", "crashed", "other_nonzero", "unavailable"]);
const PROCESS_STDERR_CLASSES = new Set(["empty", "module_resolution", "syntax_error", "permission_denied", "shared_library_missing", "sandbox_failure", "other_nonempty", "unavailable"]);

function sanitizeProcessOutcome(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).sort().join(",") !== "exitCodeClass,oomKilled,runtimeErrorPresent,stderrClass" ||
      typeof value.oomKilled !== "boolean" || typeof value.runtimeErrorPresent !== "boolean" || !PROCESS_EXIT_CLASSES.has(value.exitCodeClass) || !PROCESS_STDERR_CLASSES.has(value.stderrClass)) {
    throw new TypeError("processOutcome projection is invalid");
  }
  return { oomKilled: value.oomKilled, runtimeErrorPresent: value.runtimeErrorPresent, exitCodeClass: value.exitCodeClass, stderrClass: value.stderrClass };
}

const LAUNCH_NAME_CLASSES = new Set(["Error", "TypeError", "TimeoutError", "RangeError", "Other"]);
const LAUNCH_CODE_CLASSES = new Set(["ENOENT", "EACCES", "EPERM", "ETIMEDOUT", "EMFILE", "ENFILE", "ENOMEM", "EPIPE", "ECONNRESET", "ERR_CHILD_PROCESS_STDIO_MAXBUFFER", "ERR_INVALID_ARG_TYPE", "ERR_INVALID_ARG_VALUE", "Other", "none"]);
const LAUNCH_SIGNATURE_KEYS = ["sandbox", "namespace", "failed_launch", "browser_closed", "executable", "permission", "shared_library", "resource", "DevTools"];

function sanitizeLaunchErrorProjection(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !LAUNCH_NAME_CLASSES.has(value.nameClass) || !LAUNCH_CODE_CLASSES.has(value.codeClass)) {
    throw new TypeError("launchError projection is invalid");
  }
  const keys = Object.keys(value).sort();
  if (keys.join(",") !== "codeClass,nameClass,signatures") throw new TypeError("launchError projection fields are invalid");
  const signatures = value.signatures;
  if (!signatures || typeof signatures !== "object" || Array.isArray(signatures) || Object.keys(signatures).sort().join(",") !== [...LAUNCH_SIGNATURE_KEYS].sort().join(",") ||
      LAUNCH_SIGNATURE_KEYS.some((key) => typeof signatures[key] !== "boolean")) throw new TypeError("launchError signature projection is invalid");
  return { nameClass: value.nameClass, codeClass: value.codeClass, signatures: Object.fromEntries(LAUNCH_SIGNATURE_KEYS.map((key) => [key, signatures[key]])) };
}

export function sanitizeChromiumSmokeDiagnostic(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("diagnostic must be an object");
  if (Object.keys(input).some((key) => !["stage", "code", "accepted", "launchError", "processOutcome"].includes(key))) throw new TypeError("diagnostic has unknown fields");
  const { stage, code, accepted, launchError, processOutcome } = input;
  if (!STAGES.has(stage)) throw new TypeError("stage is not allowlisted");
  if (!CODES.has(code)) throw new TypeError("code is not allowlisted");
  if (accepted !== undefined && typeof accepted !== "boolean") throw new TypeError("accepted must be boolean");
  const diagnostic = { stage, code };
  if (accepted !== undefined) diagnostic.accepted = accepted;
  if (launchError !== undefined) diagnostic.launchError = sanitizeLaunchErrorProjection(launchError);
  if (processOutcome !== undefined) {
    if (code !== "browser_process_failed") throw new TypeError("processOutcome is valid only for browser_process_failed");
    diagnostic.processOutcome = sanitizeProcessOutcome(processOutcome);
  }
  return diagnostic;
}
