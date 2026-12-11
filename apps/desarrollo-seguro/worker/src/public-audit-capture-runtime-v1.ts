import {
  parsePublicAuditCaptureRequestV1,
  parsePublicAuditCaptureResponseV1,
  PUBLIC_AUDIT_CAPTURE_EXECUTOR_MAX_RESPONSE_BYTES_V1,
  type PublicAuditCaptureResponseV1,
} from "./public-audit-capture-executor-v1.js";
import { publicAuditCaptureContainerArgumentsV1 } from "./public-audit-capture-container-arguments-v1.js";
import { removeContainer, removeNetwork } from "./runtime-resource-cleanup.js";
import { waitForPrivacyProxy } from "./runtime-egress-lifecycle.js";
import type { RuntimeDiagnosticWriter } from "./runtime-diagnostics.js";

export const PUBLIC_AUDIT_CAPTURE_RUNTIME_BYTE_LIMIT_V1 = 16 * 1024 * 1024;
export const PUBLIC_AUDIT_CAPTURE_RUNTIME_TIMEOUT_MS_V1 = 120_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const DOCKER_NAME = /^[a-z0-9][a-z0-9_.-]{0,62}$/u;
const IMMUTABLE_IMAGE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}@sha256:[a-f0-9]{64}$/iu;
const RUN_LABEL = "io.desarrolloseguro.runId";
const ROLE_LABEL = "io.desarrolloseguro.role";

export type PublicAuditCaptureRuntimeConfigurationV1 = {
  runId: string;
  hostname: string;
  targetUrl: string;
  dockerBinary: string;
  dockerSocketPath: string;
  egressNetwork: string;
  captureImage: string;
  proxyImage: string;
};

export type PublicAuditCaptureRuntimeDockerV1 = (
  dockerBinary: string,
  args: string[],
  input?: string,
  signal?: AbortSignal,
  maxOutputBytes?: number,
  allowNonZeroExit?: boolean,
  timeoutMs?: number,
  dockerSocketPath?: string,
  acceptNonZeroStderr?: RegExp,
) => Promise<string>;

export type PublicAuditCaptureRuntimeV1Options = {
  configuration: PublicAuditCaptureRuntimeConfigurationV1;
  runDocker: PublicAuditCaptureRuntimeDockerV1;
  signal?: AbortSignal;
  diagnostic?: RuntimeDiagnosticWriter;
};

export async function publicAuditCaptureRuntimeV1(
  options: PublicAuditCaptureRuntimeV1Options,
): Promise<PublicAuditCaptureResponseV1> {
  const { configuration, runDocker, signal } = options;
  validateConfiguration(configuration);
  const request = parsePublicAuditCaptureRequestV1({
    protocolVersion: 1,
    requestId: configuration.runId,
    hostname: configuration.hostname,
    targetUrl: configuration.targetUrl,
  });
  const names = resourceNames(configuration.runId);
  const diagnostic = options.diagnostic ?? (() => undefined);
  let internalNetworkMayExist = false;
  let proxyMayExist = false;
  let captureMayExist = false;
  let response: PublicAuditCaptureResponseV1 | undefined;
  let operationFailure: unknown;

  try {
    throwIfAborted(signal);
    internalNetworkMayExist = true;
    await runDocker(configuration.dockerBinary, [
      "network", "create", "--internal",
      "--label", `${RUN_LABEL}=${configuration.runId}`,
      "--label", `${ROLE_LABEL}=public-audit-capture-network`,
      names.internalNetwork,
    ], undefined, signal, 4_096, false, 10_000, configuration.dockerSocketPath);

    proxyMayExist = true;
    await runDocker(configuration.dockerBinary, proxyArguments(configuration, names.proxy),
      undefined, signal, 4_096, false, 15_000, configuration.dockerSocketPath);
    await runDocker(configuration.dockerBinary, [
      "network", "connect", "--alias", "public-capture-proxy", names.internalNetwork, names.proxy,
    ], undefined, signal, 4_096, false, 10_000, configuration.dockerSocketPath);
    await waitForPrivacyProxy({
      dockerBinary: configuration.dockerBinary,
      dockerSocketPath: configuration.dockerSocketPath,
      containerName: names.proxy,
      signal: signal ?? new AbortController().signal,
    }, runDocker);

    throwIfAborted(signal);
    captureMayExist = true;
    const output = await runDocker(
      configuration.dockerBinary,
      publicAuditCaptureContainerArgumentsV1({
        runId: configuration.runId,
        containerName: names.capture,
        internalNetwork: names.internalNetwork,
        image: configuration.captureImage,
      }),
      `${JSON.stringify(request)}\n`,
      signal,
      PUBLIC_AUDIT_CAPTURE_EXECUTOR_MAX_RESPONSE_BYTES_V1,
      false,
      PUBLIC_AUDIT_CAPTURE_RUNTIME_TIMEOUT_MS_V1,
      configuration.dockerSocketPath,
    );
    if (Buffer.byteLength(output, "utf8") > PUBLIC_AUDIT_CAPTURE_EXECUTOR_MAX_RESPONSE_BYTES_V1) {
      throw new Error("public_audit_capture_response_too_large");
    }
    let parsedOutput: unknown;
    try {
      parsedOutput = JSON.parse(output.trim()) as unknown;
    } catch {
      throw new Error("public_audit_capture_response_invalid");
    }
    response = parsePublicAuditCaptureResponseV1(parsedOutput, request);
  } catch (error) {
    operationFailure = error;
  }

  const cleanupResults = await cleanupResources({
    configuration,
    names,
    runDocker,
    diagnostic,
    captureMayExist,
    proxyMayExist,
    internalNetworkMayExist,
  });
  if (!cleanupResults) throw new Error("public_audit_capture_cleanup_failed", { cause: operationFailure });
  if (operationFailure) throw operationFailure;
  if (!response) throw new Error("public_audit_capture_response_invalid");
  return response;
}

function validateConfiguration(configuration: PublicAuditCaptureRuntimeConfigurationV1): void {
  if (!UUID.test(configuration.runId) || !DOCKER_NAME.test(configuration.egressNetwork) ||
      configuration.egressNetwork === "host" || configuration.egressNetwork === "none" ||
      !IMMUTABLE_IMAGE.test(configuration.captureImage) || !IMMUTABLE_IMAGE.test(configuration.proxyImage) ||
      !configuration.dockerBinary.startsWith("/") || !configuration.dockerSocketPath.startsWith("/")) {
    throw new Error("public_capture_runtime_config_invalid");
  }
}

function resourceNames(runId: string): { internalNetwork: string; proxy: string; capture: string } {
  return {
    internalNetwork: `development-security-public-${runId}`,
    proxy: `development-security-public-proxy-${runId}`,
    capture: `development-security-public-capture-${runId}`,
  };
}

function proxyArguments(
  configuration: PublicAuditCaptureRuntimeConfigurationV1,
  proxyName: string,
): string[] {
  return [
    "run", "--detach", "--name", proxyName,
    "--label", `${RUN_LABEL}=${configuration.runId}`,
    "--label", `${ROLE_LABEL}=public-audit-capture-proxy`,
    "--network", configuration.egressNetwork,
    "--read-only", "--user", "1000:1000", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--pids-limit", "64",
    "--memory", "128m", "--memory-swap", "128m", "--cpus", "0.25",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000",
    "--log-driver", "local",
    "--log-opt", "max-size=1m", "--log-opt", "max-file=2",
    "--env", `DS_PRIVACY_MAX_RECEIVED_BYTES=${PUBLIC_AUDIT_CAPTURE_RUNTIME_BYTE_LIMIT_V1}`,
    configuration.proxyImage,
  ];
}

async function cleanupResources(options: {
  configuration: PublicAuditCaptureRuntimeConfigurationV1;
  names: ReturnType<typeof resourceNames>;
  runDocker: PublicAuditCaptureRuntimeDockerV1;
  diagnostic: RuntimeDiagnosticWriter;
  captureMayExist: boolean;
  proxyMayExist: boolean;
  internalNetworkMayExist: boolean;
}): Promise<boolean> {
  const { configuration, names, runDocker, diagnostic } = options;
  let success = true;
  if (options.captureMayExist) {
    success = await removeContainer(configuration.dockerBinary, names.capture, configuration.dockerSocketPath,
      "executor_container_cleanup", diagnostic, runDocker) && success;
  }
  if (options.proxyMayExist) {
    success = await removeContainer(configuration.dockerBinary, names.proxy, configuration.dockerSocketPath,
      "executor_container_cleanup", diagnostic, runDocker) && success;
  }
  if (options.internalNetworkMayExist) {
    success = await removeNetwork(configuration.dockerBinary, names.internalNetwork, configuration.dockerSocketPath,
      diagnostic, runDocker) && success;
  }
  return success;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new Error("request_aborted");
}
