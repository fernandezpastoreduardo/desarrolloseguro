import type { PublicAuditCaptureRuntimeDockerV1 } from "./public-audit-capture-runtime-v1.js";
import {
  PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_REQUEST_BYTES_V1,
  PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_RESPONSE_BYTES_V1,
  parsePublicAuditCaptureProxyDnsControlRequestLineV1,
  parsePublicAuditCaptureProxyDnsControlResponseLineV1,
  type PublicAuditCaptureProxyDnsBranchV1,
  type PublicAuditCaptureProxyDnsCheckpointV1,
  type PublicAuditCaptureProxyDnsFactsResponseV1,
  type PublicAuditCaptureProxyDnsPhaseV1,
  type PublicAuditCaptureProxyDnsReadFactsRequestV1,
  type PublicAuditCaptureProxyDnsSetContextRequestV1,
  type PublicAuditCaptureProxyDnsControlStateV1,
} from "./public-audit-capture-proxy-dns-control-protocol-v1.js";

const RUN_LABEL = "io.desarrolloseguro.runId";
const ANALYSIS_LABEL = "io.desarrolloseguro.analysisId";
const ROLE_LABEL = "io.desarrolloseguro.role";
const CONTAINER_PREFIX = "development-security-public-proxy-";
const CONTROL_ENTRYPOINT = "/workspace/apps/desarrollo-seguro/worker/dist/public-audit-capture-proxy-dns-control-cli-entrypoint-v1.js";
const INSPECT_FORMAT = `{{.Id}}|{{.State.Running}}|{{index .Config.Labels "${RUN_LABEL}"}}|{{index .Config.Labels "${ANALYSIS_LABEL}"}}|{{index .Config.Labels "${ROLE_LABEL}"}}`;
const MAX_INSPECT_OUTPUT_BYTES = 4 * 1024;
const MAX_CONTROL_TIMEOUT_MS = 5_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const CONTAINER_ID = /^[a-f0-9]{64}$/u;

export type PublicAuditCaptureProxyDnsDockerControlConfigurationV1 = {
  dockerBinary: string;
  dockerSocketPath: string;
  analysisId: string;
  runId: string;
  requestId: string;
  branch: PublicAuditCaptureProxyDnsBranchV1;
  maxAttempts: number;
  signal: AbortSignal;
};

export type PublicAuditCaptureProxyDnsDockerControlV1 = {
  setContext(phase: PublicAuditCaptureProxyDnsPhaseV1, checkpoint: PublicAuditCaptureProxyDnsCheckpointV1): Promise<void>;
  readFacts(): Promise<PublicAuditCaptureProxyDnsFactsResponseV1>;
};

/** Sends bounded DNS-control messages to the one run-scoped proxy after checking its Docker labels. */
export function createPublicAuditCaptureProxyDnsDockerControlV1(
  configuration: PublicAuditCaptureProxyDnsDockerControlConfigurationV1,
  runDocker: PublicAuditCaptureRuntimeDockerV1,
): PublicAuditCaptureProxyDnsDockerControlV1 {
  const containerName = `${CONTAINER_PREFIX}${configuration.runId}`;
  validateConfiguration(configuration, containerName, runDocker);
  let state: PublicAuditCaptureProxyDnsControlStateV1 | undefined;
  let factsRead = false;

  return {
    setContext: async (phase, checkpoint) => {
      assertOpen();
      const request: PublicAuditCaptureProxyDnsSetContextRequestV1 = {
        protocolVersion: 1,
        kind: "set_context",
        analysisId: configuration.analysisId,
        runId: configuration.runId,
        requestId: configuration.requestId,
        branch: configuration.branch,
        phase,
        checkpoint,
        contextSequence: (state?.contextSequence ?? 0) + 1,
      };
      const line = `${JSON.stringify(request)}\n`;
      const parsed = parsePublicAuditCaptureProxyDnsControlRequestLineV1(line, state);
      const responseLine = await send(request, line);
      parsePublicAuditCaptureProxyDnsControlResponseLineV1(responseLine, parsed.request, parsed.state);
      state = parsed.state;
    },
    readFacts: async () => {
      assertOpen();
      const request: PublicAuditCaptureProxyDnsReadFactsRequestV1 = {
        protocolVersion: 1,
        kind: "read_dns_facts",
        analysisId: configuration.analysisId,
        runId: configuration.runId,
        requestId: configuration.requestId,
      };
      const line = `${JSON.stringify(request)}\n`;
      const parsed = parsePublicAuditCaptureProxyDnsControlRequestLineV1(line, state);
      const responseLine = await send(request, line);
      const response = parsePublicAuditCaptureProxyDnsControlResponseLineV1(responseLine, parsed.request, parsed.state);
      if (response.kind !== "dns_facts" || response.attemptsConsumed > configuration.maxAttempts) {
        throw new Error("public_audit_capture_proxy_dns_control_response_invalid");
      }
      factsRead = true;
      state = parsed.state;
      return response;
    },
  };

  function assertOpen(): void {
    if (configuration.signal.aborted) throw new Error("request_aborted");
    if (factsRead) throw new Error("public_audit_capture_proxy_dns_control_closed");
  }

  async function send(
    request: PublicAuditCaptureProxyDnsSetContextRequestV1 | PublicAuditCaptureProxyDnsReadFactsRequestV1,
    line: string,
  ): Promise<string> {
    if (Buffer.byteLength(line, "utf8") > PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_REQUEST_BYTES_V1) return invalid();
    try {
      const containerId = await verifyContainer();
      const output = await runDocker(configuration.dockerBinary, [
        "exec", "--interactive", containerId, "node", CONTROL_ENTRYPOINT,
      ], line, configuration.signal, PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_RESPONSE_BYTES_V1,
      false, MAX_CONTROL_TIMEOUT_MS, configuration.dockerSocketPath);
      if (Buffer.byteLength(output, "utf8") > PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_RESPONSE_BYTES_V1) return invalid();
      return output;
    } catch (error) {
      if (configuration.signal.aborted) throw new Error("request_aborted", { cause: error });
      if (error instanceof Error && error.message === "request_aborted") throw error;
      throw new Error(request.kind === "read_dns_facts"
        ? "public_audit_capture_proxy_dns_facts_read_failed"
        : "public_audit_capture_proxy_dns_context_update_failed", { cause: error });
    }
  }

  async function verifyContainer(): Promise<string> {
    const inspection = await runDocker(configuration.dockerBinary, [
      "inspect", `--format=${INSPECT_FORMAT}`, containerName,
    ], undefined, configuration.signal, MAX_INSPECT_OUTPUT_BYTES, false, MAX_CONTROL_TIMEOUT_MS,
    configuration.dockerSocketPath);
    const [containerId, running, runId, analysisId, role, ...extra] = inspection.trim().split("|");
    if (extra.length > 0 || !containerId || !CONTAINER_ID.test(containerId) || running !== "true" ||
        runId !== configuration.runId || analysisId !== configuration.analysisId || role !== "public-audit-capture-proxy") {
      return invalid();
    }
    return containerId;
  }
}

function validateConfiguration(
  configuration: PublicAuditCaptureProxyDnsDockerControlConfigurationV1,
  containerName: string,
  runDocker: PublicAuditCaptureRuntimeDockerV1,
): void {
  if (!configuration || !configuration.dockerBinary.startsWith("/") || !configuration.dockerSocketPath.startsWith("/") ||
      !UUID.test(configuration.analysisId) || !UUID.test(configuration.runId) || !UUID.test(configuration.requestId) ||
      configuration.analysisId === configuration.runId || configuration.analysisId === configuration.requestId ||
      configuration.runId === configuration.requestId || !["reject", "accept_withdraw"].includes(configuration.branch) ||
      !Number.isSafeInteger(configuration.maxAttempts) || configuration.maxAttempts < 1 || configuration.maxAttempts > 300 ||
      !(configuration.signal instanceof AbortSignal) || !containerName.startsWith(CONTAINER_PREFIX) ||
      typeof runDocker !== "function") invalid();
}

function invalid(): never {
  throw new Error("public_audit_capture_proxy_dns_control_config_invalid");
}
