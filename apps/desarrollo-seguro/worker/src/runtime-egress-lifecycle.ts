import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type { TransportV1ExecutorRequest } from "./transport-v1-executor-protocol.js";
import {
  brokerArguments,
  dockerCommandArguments,
  EGRESS_SOCKET_DIRECTORY,
} from "./runtime-container-arguments.js";
import { classifyBrokerStartupStderr } from "./runtime-docker-diagnostics.js";

export const MAX_BROKER_STARTUP_OUTPUT_BYTES = 4 * 1024;
const MAX_BROKER_STARTUP_ERROR_BYTES = 4 * 1024;

const SAFE_BROKER_STARTUP_FAILURES: ReadonlySet<string> = new Set([
  "egress_broker_startup_invalid",
  "egress_broker_startup_failed",
  "egress_broker_socket_invalid",
  "egress_broker_socket_directory_invalid",
  "egress_broker_socket_setup_failed",
  "egress_broker_socket_listen_failed",
  "runtime_broker_process_error",
  "runtime_broker_process_exited",
  "runtime_broker_process_killed",
  "runtime_broker_application_failed",
  "runtime_broker_container_start_failed",
  "runtime_broker_entrypoint_failed",
  "runtime_broker_ready_timeout",
  "runtime_broker_module_load_failed",
  "runtime_broker_core_package_missing",
  "runtime_broker_html_parser_missing",
  "runtime_broker_persistence_package_missing",
  "runtime_broker_entrypoint_module_missing",
  "runtime_broker_permission_denied",
  "runtime_broker_file_missing",
  "runtime_broker_network_missing",
  "runtime_broker_image_unavailable",
  "runtime_broker_mount_invalid",
  "runtime_broker_container_runtime_failed",
  "runtime_broker_name_conflict",
]);

const BROKER_INITIALIZER =
  `chown 1000:1000 ${EGRESS_SOCKET_DIRECTORY} && chmod 0700 ${EGRESS_SOCKET_DIRECTORY}`;

export type RuntimeEgressDockerCommand = (
  dockerBinary: string,
  args: string[],
  input?: string,
  signal?: AbortSignal,
  maxOutputBytes?: number,
  allowNonZeroExit?: boolean,
  timeoutMs?: number,
  dockerSocketPath?: string,
) => Promise<string>;

export type RuntimeEgressSpawn = (
  command: string,
  args: string[],
  options: { stdio: ["pipe", "pipe", "pipe"] },
) => ChildProcessWithoutNullStreams;

export function isSafeBrokerStartupFailure(message: string): boolean {
  return SAFE_BROKER_STARTUP_FAILURES.has(message);
}

export async function initializeBrokerVolume(
  options: {
    dockerBinary: string;
    dockerSocketPath: string;
    brokerImage: string;
    volumeName: string;
    signal: AbortSignal;
  },
  runDocker: RuntimeEgressDockerCommand,
): Promise<void> {
  await runDocker(options.dockerBinary, [
    "run", "--rm",
    "--network", "none",
    "--user", "0:0",
    "--mount", `type=volume,source=${options.volumeName},target=${EGRESS_SOCKET_DIRECTORY}`,
    "--entrypoint", "/bin/sh",
    options.brokerImage,
    "-c", BROKER_INITIALIZER,
  ], undefined, options.signal, undefined, undefined, undefined, options.dockerSocketPath);
}

export function startBroker(
  options: {
    dockerBinary: string;
    brokerImage: string;
    dockerSocketPath: string;
    brokerNetwork: string;
    brokerName: string;
    volumeName: string;
    request: { hostname: string; profileVersion: TransportV1ExecutorRequest["profileVersion"]; targetPath: string };
  },
  spawnProcess: RuntimeEgressSpawn = spawn,
  writeInternalDiagnostic: (chunk: string) => void = (chunk) => process.stderr.write(chunk),
): ChildProcessWithoutNullStreams {
  const child = spawnProcess(options.dockerBinary, dockerCommandArguments(options.dockerSocketPath, brokerArguments(
    options.brokerImage,
    options.brokerNetwork,
    options.brokerName,
    options.volumeName,
  )), { stdio: ["pipe", "pipe", "pipe"] });
  child.stdin.end(`${JSON.stringify({
    protocolVersion: 1,
    hostname: options.request.hostname,
    profileVersion: options.request.profileVersion,
    ...(options.request.profileVersion === "domain-v5" ? { targetPath: options.request.targetPath } : {}),
  })}\n`);
  child.stderr.on("data", (chunk: Buffer | string) => {
    try {
      writeInternalDiagnostic(Buffer.isBuffer(chunk) ? chunk.toString("utf8") : chunk);
    } catch {
      // Diagnostics must not change the lifetime or result of a scan.
    }
  });
  return child;
}

export async function waitForPrivacyProxy(
  options: {
    dockerBinary: string;
    dockerSocketPath: string;
    containerName: string;
    signal: AbortSignal;
  },
  runDocker: RuntimeEgressDockerCommand,
  timing: { timeoutMs?: number; pollIntervalMs?: number } = {},
): Promise<void> {
  const deadline = Date.now() + (timing.timeoutMs ?? 5_000);
  const pollIntervalMs = timing.pollIntervalMs ?? 100;
  while (Date.now() < deadline) {
    if (options.signal.aborted) throw new Error("request_aborted");
    try {
      const output = await runDocker(options.dockerBinary, ["logs", "--tail", "20", options.containerName], undefined,
        options.signal, MAX_BROKER_STARTUP_OUTPUT_BYTES, true, 1_000, options.dockerSocketPath);
      if (output.includes('"event":"privacy_proxy_ready"')) return;
    } catch { /* The container may not have emitted its startup line yet. */ }
    await new Promise((resolveWait) => setTimeout(resolveWait, pollIntervalMs));
  }
  throw new Error("privacy_proxy_ready_timeout");
}

/**
 * Plazo de cada orden al daemon al cerrar el proxy. Con 1 s para `docker logs` y el equipo cargado se daban por
 * perdidas estadísticas ya volcadas. El plazo del trabajo (`signal`) sigue mandando.
 */
const PROXY_STATS_COMMAND_TIMEOUT_MS = 10_000;

export type PrivacyProxyStats = {
  openedConnections: number; receivedBytes: number; budgetExceeded: boolean; rejectedConnections: number;
};

export async function stopPrivacyProxyAndReadStats(
  options: {
    dockerBinary: string;
    dockerSocketPath: string;
    containerName: string;
    signal: AbortSignal;
  },
  runDocker: RuntimeEgressDockerCommand,
  writeDiagnostic: (line: string) => void = (line) => { process.stderr.write(`${line}\n`); },
): Promise<PrivacyProxyStats | null> {
  const startedAt = performance.now();
  let step: "stop" | "logs" = "stop";
  let stopMs: number | undefined;
  try {
    await runDocker(options.dockerBinary, ["stop", "--time", "3", options.containerName], undefined, options.signal,
      MAX_BROKER_STARTUP_OUTPUT_BYTES, false, PROXY_STATS_COMMAND_TIMEOUT_MS, options.dockerSocketPath);
    stopMs = Math.round(performance.now() - startedAt);
    step = "logs";
    const output = await runDocker(options.dockerBinary, ["logs", "--tail", "20", options.containerName], undefined,
      options.signal, MAX_BROKER_STARTUP_OUTPUT_BYTES, true, PROXY_STATS_COMMAND_TIMEOUT_MS, options.dockerSocketPath);
    const stats = parsePrivacyProxyStats(output);
    if (stats) return stats;
    writeDiagnostic(JSON.stringify({
      type: "privacy_proxy_stats_unavailable",
      step: "stats_line",
      code: "stats_line_missing",
      stopMs,
      elapsedMs: Math.round(performance.now() - startedAt),
      logLines: output.split(/\r?\n/u).filter((line) => line.length > 0).length,
      ...await readContainerExit(options, runDocker),
    }));
  } catch (error) {
    writeDiagnostic(JSON.stringify({
      type: "privacy_proxy_stats_unavailable",
      step,
      code: error instanceof Error && /^[a-z0-9_]{1,64}$/u.test(error.message) ? error.message : "unclassified",
      ...(stopMs === undefined ? {} : { stopMs }),
      elapsedMs: Math.round(performance.now() - startedAt),
    }));
  }
  return null;
}

function parsePrivacyProxyStats(output: string): PrivacyProxyStats | null {
  for (const line of output.split(/\r?\n/u).reverse()) {
    try {
      const value: unknown = JSON.parse(line);
      if (isRecord(value) && value.event === "privacy_proxy_stats" && Number.isSafeInteger(value.openedConnections) &&
          Number.isSafeInteger(value.receivedBytes) &&
          typeof value.budgetExceeded === "boolean" && Number.isSafeInteger(value.rejectedConnections)) {
        return {
          openedConnections: value.openedConnections as number,
          receivedBytes: value.receivedBytes as number,
          budgetExceeded: value.budgetExceeded,
          rejectedConnections: value.rejectedConnections as number,
        };
      }
    } catch { /* Ignore bounded startup lines. */ }
  }
  return null;
}

/** Código de salida del proxy parado: 137 es que no volcó antes del SIGKILL (o sin memoria, con `oomKilled`). */
async function readContainerExit(
  options: { dockerBinary: string; dockerSocketPath: string; containerName: string; signal: AbortSignal },
  runDocker: RuntimeEgressDockerCommand,
): Promise<{ containerExitCode: number; oomKilled: boolean } | Record<string, never>> {
  try {
    const state = await runDocker(options.dockerBinary,
      ["inspect", "--format", "{{.State.ExitCode}} {{.State.OOMKilled}}", options.containerName], undefined,
      options.signal, MAX_BROKER_STARTUP_OUTPUT_BYTES, false, 1_000, options.dockerSocketPath);
    const match = /^(\d{1,3}) (true|false)$/u.exec(state.trim());
    return match ? { containerExitCode: Number(match[1]), oomKilled: match[2] === "true" } : {};
  } catch { return {}; }
}

export function waitForBrokerReady(
  child: ChildProcessWithoutNullStreams,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let receivedBytes = 0;
    let buffer = "";
    let stderrBuffer = "";
    let startupFailureCode: string | undefined;
    let settled = false;
    const timer = setTimeout(() => finish(new Error("runtime_broker_ready_timeout")), timeoutMs);
    const onAbort = () => finish(new Error("request_aborted"));
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      child.stdout.removeListener("data", onData);
      child.stderr.removeListener("data", onStderr);
      child.removeListener("error", onError);
      child.removeListener("close", onClose);
      if (error) reject(error);
      else resolve();
    };
    const onData = (chunk: Buffer) => {
      receivedBytes += chunk.byteLength;
      if (receivedBytes > MAX_BROKER_STARTUP_OUTPUT_BYTES) {
        finish(new Error("runtime_coordinator_unavailable"));
        return;
      }
      buffer += chunk.toString("utf8");
      if (buffer.split(/\r?\n/u).some((line) => line === '{"protocolVersion":1,"state":"ready"}')) {
        finish();
      }
    };
    const onStderr = (chunk: Buffer) => {
      const output = chunk.toString("utf8");
      if (stderrBuffer.length < MAX_BROKER_STARTUP_ERROR_BYTES) {
        stderrBuffer += output.slice(0, MAX_BROKER_STARTUP_ERROR_BYTES - stderrBuffer.length);
      }
      const code = output.trim();
      if (SAFE_BROKER_STARTUP_FAILURES.has(code)) startupFailureCode = code;
    };
    const onError = () => finish(new Error(startupFailureCode ?? "runtime_broker_process_error"));
    const onClose = (exitCode: number | null, signalName: string | null) => {
      if (startupFailureCode) {
        finish(new Error(startupFailureCode));
        return;
      }
      const diagnosticCode = classifyBrokerStartupStderr(stderrBuffer);
      if (diagnosticCode) {
        finish(new Error(diagnosticCode));
        return;
      }
      if (signalName === "SIGKILL") {
        finish(new Error("runtime_broker_process_killed"));
        return;
      }
      if (exitCode === 125) {
        finish(new Error("runtime_broker_container_start_failed"));
        return;
      }
      if (exitCode === 126 || exitCode === 127) {
        finish(new Error("runtime_broker_entrypoint_failed"));
        return;
      }
      if (exitCode === 1) {
        finish(new Error("runtime_broker_application_failed"));
        return;
      }
      finish(new Error("runtime_broker_process_exited"));
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onStderr);
    child.once("error", onError);
    child.once("close", onClose);
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) onAbort();
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
