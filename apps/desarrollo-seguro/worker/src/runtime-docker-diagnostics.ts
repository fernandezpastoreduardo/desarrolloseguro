import type { PrivacyProxyStats } from "./runtime-egress-lifecycle.js";
import type { PrivacyBrowserObservation } from "./privacy-browser-observer.js";
import type { RuntimeDiagnosticCode } from "./runtime-diagnostics.js";

export function classifyBrokerStartupStderr(output: string): string | undefined {
  const normalized = output.toLowerCase();
  if (normalized.includes("network") && normalized.includes("not found")) {
    return "runtime_broker_network_missing";
  }
  if (normalized.includes("container name") && normalized.includes("already in use")) {
    return "runtime_broker_name_conflict";
  }
  if (normalized.includes("no such image") || normalized.includes("pull access denied") ||
      normalized.includes("repository does not exist")) {
    return "runtime_broker_image_unavailable";
  }
  if (normalized.includes("invalid mount config") || normalized.includes("mounts denied") ||
      normalized.includes("mount source path does not exist")) {
    return "runtime_broker_mount_invalid";
  }
  if (normalized.includes("@desarrolloseguro/core")) {
    return "runtime_broker_core_package_missing";
  }
  if (normalized.includes("@desarrolloseguro/persistence")) {
    return "runtime_broker_persistence_package_missing";
  }
  if (normalized.includes("parse5")) return "runtime_broker_html_parser_missing";
  if (normalized.includes("transport-v1-egress-broker-child")) {
    return "runtime_broker_entrypoint_module_missing";
  }
  if (normalized.includes("cannot find module") || normalized.includes("module_not_found")) {
    return "runtime_broker_module_load_failed";
  }
  if (normalized.includes("permission denied") || normalized.includes("operation not permitted")) {
    return "runtime_broker_permission_denied";
  }
  if (normalized.includes("no such file or directory")) {
    return "runtime_broker_file_missing";
  }
  if (normalized.includes("failed to create task") || normalized.includes("failed to start shim") ||
      normalized.includes("error creating container")) {
    return "runtime_broker_container_runtime_failed";
  }
  return undefined;
}

export function createLabPrivacyObservationDiagnostic(
  observation: PrivacyBrowserObservation,
  proxyStats: PrivacyProxyStats | null,
) {
  const summarizeFlow = (flow: PrivacyBrowserObservation["initial"]) => ({
    status: flow.status,
    pageLoaded: flow.pageLoaded,
    beforeChoiceSnapshotPresent: flow.phaseEvidence.beforeChoice !== null,
    beforeChoiceCookiesComplete: flow.phaseEvidence.beforeChoice?.cookieReadComplete ?? null,
    requestCount: flow.phaseEvidence.networkRequests.length,
  });
  return {
    type: "lab_privacy_observation_diagnostic",
    status: observation.status,
    flows: {
      initial: summarizeFlow(observation.initial),
      informationNoticeAcknowledgement: observation.informationNoticeAcknowledgement
        ? summarizeFlow(observation.informationNoticeAcknowledgement)
        : null,
      accept: summarizeFlow(observation.accept),
      reject: summarizeFlow(observation.reject),
    },
    proxy: proxyStats,
  } as const;
}

export function createLabDockerFailureDiagnostic(command: string | undefined, output: string) {
  const safeCommand = ["run", "network", "volume", "stop", "logs", "rm", "exec"].includes(command ?? "")
    ? command
    : "other";
  const safeOutput = output
    .replace(/https?:\/\/\S+/giu, "[url]")
    .replace(/[\r\n\t]+/gu, " ")
    .replace(/\s{2,}/gu, " ")
    .slice(0, 500);
  return { type: "lab_docker_command_failure", command: safeCommand, detail: safeOutput } as const;
}

export function classifyDockerCommandFailure(output: string): RuntimeDiagnosticCode {
  const normalized = output.toLowerCase();
  if (/permission denied|operation not permitted/u.test(normalized)) {
    return "docker_permission_denied";
  }
  if (/cannot connect to the docker daemon|error during connect|is the docker daemon running/u.test(normalized)) {
    return "docker_daemon_unavailable";
  }
  // El daemon responde «removal of container <nombre> is already in progress» (el nombre va en medio).
  if (/removal (?:of [^\n]*? )?is already in progress|being removed/u.test(normalized)) {
    return "docker_removal_in_progress";
  }
  if (/volume(?: .*?)? is in use|resource is in use|device or resource busy/u.test(normalized)) {
    return "docker_resource_in_use";
  }
  return "docker_runtime_command_failed";
}
