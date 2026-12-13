import type { PublicAuditCaptureRuntimeDockerV2 } from "./docker-public-audit-capture-session-opener-v2.js";
import {
  parsePublicAuditLunaRecheckProxyRequestV2,
  parsePublicAuditLunaRecheckProxyResponseV2,
  type PublicAuditLunaRecheckProxyRequestV2,
  type PublicAuditLunaRecheckProxyResponseV2,
} from "./public-audit-luna-recheck-proxy-protocol-v2.js";

const RUN_LABEL = "io.desarrolloseguro.runId";
const ANALYSIS_LABEL = "io.desarrolloseguro.analysisId";
const ROLE_LABEL = "io.desarrolloseguro.role";
const EXPECTED_ROLE = "public-audit-recheck-proxy-v2";
const PROBE_ENTRYPOINT = "apps/desarrollo-seguro/worker/dist/public-audit-luna-recheck-proxy-control-cli-entrypoint-v2.js";
const MAX_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_BYTES = 8 * 1_024;

export type PublicAuditLunaRecheckProxyClientConfigurationV2 = {
  dockerBinary: string;
  dockerSocketPath: string;
  analysisId: string;
};

export type PublicAuditLunaRecheckProxyClientDependenciesV2 = {
  runDocker: PublicAuditCaptureRuntimeDockerV2;
  timeoutMs?: number;
};

/** Invokes a one-shot, identity-checked loopback operation inside the isolated egress proxy. */
export function createPublicAuditLunaRecheckProxyClientV2(
  configuration: PublicAuditLunaRecheckProxyClientConfigurationV2,
  dependencies: PublicAuditLunaRecheckProxyClientDependenciesV2,
): {
  observe(requestInput: PublicAuditLunaRecheckProxyRequestV2, signal: AbortSignal): Promise<PublicAuditLunaRecheckProxyResponseV2>;
} {
  validateConfiguration(configuration, dependencies);
  const timeoutMs = dependencies.timeoutMs ?? MAX_TIMEOUT_MS;
  return {
    async observe(requestInput, signal) {
      const request = parsePublicAuditLunaRecheckProxyRequestV2(requestInput);
      if (request.analysisId !== configuration.analysisId) throw new Error("public_audit_luna_recheck_proxy_client_identity_invalid");
      if (!isAbortSignal(signal) || signal.aborted) throw new Error("public_audit_luna_recheck_proxy_client_cancelled");
      const containerName = `development-security-public-recheck-proxy-v2-${request.runId}`;
      await verifyProxyIdentity(containerName, request, signal, configuration, dependencies.runDocker);
      if (signal.aborted) throw new Error("public_audit_luna_recheck_proxy_client_cancelled");

      let output: string;
      try {
        output = await dependencies.runDocker(configuration.dockerBinary,
          ["exec", "--interactive", containerName, "node", PROBE_ENTRYPOINT],
          `${JSON.stringify(request)}\n`, signal, MAX_OUTPUT_BYTES, false, timeoutMs, configuration.dockerSocketPath);
      } catch {
        if (signal.aborted) throw new Error("public_audit_luna_recheck_proxy_client_cancelled");
        throw new Error("public_audit_luna_recheck_proxy_client_exec_failed");
      }
      if (signal.aborted) throw new Error("public_audit_luna_recheck_proxy_client_cancelled");
      return parsePublicAuditLunaRecheckProxyResponseV2(parseSingleJsonLine(output), request);
    },
  };
}

async function verifyProxyIdentity(
  containerName: string,
  request: PublicAuditLunaRecheckProxyRequestV2,
  signal: AbortSignal,
  configuration: PublicAuditLunaRecheckProxyClientConfigurationV2,
  runDocker: PublicAuditCaptureRuntimeDockerV2,
): Promise<void> {
  let output: string;
  try {
    output = await runDocker(configuration.dockerBinary,
      ["inspect", "--format", "{{json .State.Running}}|{{json .Config.Labels}}", containerName],
      undefined, signal, MAX_OUTPUT_BYTES, false, 5_000, configuration.dockerSocketPath);
  } catch {
    throw new Error("public_audit_luna_recheck_proxy_client_inspect_failed");
  }
  if (signal.aborted) throw new Error("public_audit_luna_recheck_proxy_client_cancelled");
  const separator = output.indexOf("|");
  if (separator < 1 || output.indexOf("|", separator + 1) !== -1) throw new Error("public_audit_luna_recheck_proxy_client_identity_invalid");
  let running: unknown;
  let labels: unknown;
  try {
    running = JSON.parse(output.slice(0, separator)) as unknown;
    labels = JSON.parse(output.slice(separator + 1).trim()) as unknown;
  } catch {
    throw new Error("public_audit_luna_recheck_proxy_client_identity_invalid");
  }
  if (running !== true || !isRecord(labels) || labels[RUN_LABEL] !== request.runId ||
      labels[ANALYSIS_LABEL] !== request.analysisId || labels[ROLE_LABEL] !== EXPECTED_ROLE) {
    throw new Error("public_audit_luna_recheck_proxy_client_identity_invalid");
  }
}

function parseSingleJsonLine(output: unknown): unknown {
  if (typeof output !== "string" || Buffer.byteLength(output, "utf8") > MAX_OUTPUT_BYTES ||
      !output.endsWith("\n") || output.slice(0, -1).includes("\n") || output.includes("\r")) {
    throw new Error("public_audit_luna_recheck_proxy_client_response_invalid");
  }
  try { return JSON.parse(output.slice(0, -1)) as unknown; }
  catch { throw new Error("public_audit_luna_recheck_proxy_client_response_invalid"); }
}

function validateConfiguration(
  configuration: PublicAuditLunaRecheckProxyClientConfigurationV2,
  dependencies: PublicAuditLunaRecheckProxyClientDependenciesV2,
): void {
  if (!isRecord(configuration) || typeof configuration.dockerBinary !== "string" || !configuration.dockerBinary.startsWith("/") ||
      typeof configuration.dockerSocketPath !== "string" || !configuration.dockerSocketPath.startsWith("/") ||
      !isUuid(configuration.analysisId) || !isRecord(dependencies) || typeof dependencies.runDocker !== "function" ||
      dependencies.timeoutMs !== undefined && (!Number.isSafeInteger(dependencies.timeoutMs) || dependencies.timeoutMs < 1 ||
        dependencies.timeoutMs > MAX_TIMEOUT_MS)) invalid();
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return isRecord(value) && typeof value.aborted === "boolean" && typeof value.addEventListener === "function" &&
    typeof value.removeEventListener === "function";
}
function isUuid(value: unknown): value is string { return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value); }
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function invalid(): never { throw new Error("public_audit_luna_recheck_proxy_client_configuration_invalid"); }
