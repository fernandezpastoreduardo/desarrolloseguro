import { createChromiumSmokeResourceNames } from "./docker-plan.mjs";

const STAGES = new Set(["certificates", "nss", "proxy", "tls_positive", "tls_untrusted", "tls_san", "egress", "topology", "sentinel", "cleanup", "fixture", "playwright_bundle", "browser", "base_image", "image_build"]);
const CODES = new Set(["accepted", "rejected", "ca_valid", "nss_imported", "nss_import_failed", "proxy_allowed", "proxy_denied", "proxy_ready", "proxy_unavailable", "fixture_ready", "fixture_unavailable", "redirect_302_final_200", "tls_untrusted_ca", "tls_hostname_mismatch", "egress_blocked", "topology_valid", "sentinel_survived", "cleanup_complete", "playwright_bundle_verified", "playwright_bundle_invalid", "base_image_missing", "image_build_timeout", "image_build_output_limit", "image_build_dependency_unavailable", "image_build_context_invalid", "image_build_failed", "container_mount_failed", "container_user_invalid", "container_runtime_failed", "container_shim_failed", "container_permission_denied", "container_operation_not_permitted", "container_read_only_filesystem", "container_network_failed", "container_entrypoint_invalid", "container_command_failed", "container_lifecycle_invalid", "container_command_timeout", "container_output_limit", "resource_cleanup_failed", "sentinel_cleanup_failed", "context_cleanup_failed", "certificates_cleanup_failed", "browser_launch_failed", "browser_sandbox_unavailable", "browser_executable_missing", "browser_profile_permission_denied", "browser_shared_library_missing", "browser_resource_exhausted", "browser_process_start_failed", "browser_target_closed", "browser_launch_timeout", "browser_launch_arguments_invalid", "browser_context_failed", "capture_failed"]);

export function createChromiumSmokeCleanupPlan({ runId }) {
  if (typeof runId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(runId)) throw new TypeError("runId must be a UUID v4");
  const id = runId.toLowerCase();
  const names = createChromiumSmokeResourceNames(id);
  const resources = [
    ["fixture-network", "network", names.fixtureNetwork],
    ["browser-network", "network", names.browserNetwork],
    ["fixture", "container", names.fixture],
    ["proxy", "container", names.proxy],
    ["browser", "container", names.browser],
    ["image-v2", "image_v2", names.image],
  ];
  return resources.map(([expectedRole, resourceType, resourceName]) => ({
    operation: "inspect_owned_then_remove",
    resourceType,
    resourceName,
    expectedRunId: id,
    expectedRole,
  }));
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

export function sanitizeChromiumSmokeDiagnostic({ stage, code, accepted, launchError } = {}) {
  if (!STAGES.has(stage)) throw new TypeError("stage is not allowlisted");
  if (!CODES.has(code)) throw new TypeError("code is not allowlisted");
  if (accepted !== undefined && typeof accepted !== "boolean") throw new TypeError("accepted must be boolean");
  const diagnostic = { stage, code };
  if (accepted !== undefined) diagnostic.accepted = accepted;
  if (launchError !== undefined) diagnostic.launchError = sanitizeLaunchErrorProjection(launchError);
  return diagnostic;
}
