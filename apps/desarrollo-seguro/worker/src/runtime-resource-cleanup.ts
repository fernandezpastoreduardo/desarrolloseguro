import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { getRuntimeDiagnosticCode } from "./runtime-failure-policy.js";
import type {
  RuntimeCleanupOperation,
  RuntimeDiagnosticCode,
  RuntimeDiagnosticStage,
  RuntimeDiagnosticWriter,
} from "./runtime-diagnostics.js";

export const DOCKER_CLEANUP_COMMAND_TIMEOUT_MS = 3_000;
/**
 * `docker rm --force` espera a detener y desmontar el contenedor: bajo carga supera los 3 s.
 * Al vencer el timeout el CLI se corta, pero el daemon sigue eliminando el contenedor.
 */
export const DOCKER_CLEANUP_CONTAINER_TIMEOUT_MS = 10_000;
export const DOCKER_CLEANUP_ATTEMPTS = 3;
export const DOCKER_CLEANUP_RETRY_DELAY_MS = 100;

/**
 * Una línea por comando de limpieza forzada (diagnóstico de producción). Solo lleva operación, etapa, intento,
 * resultado, código cerrado de causa y duración: nunca nombres de contenedor, volumen o red.
 */
export type RuntimeCleanupCommandLogEvent = {
  type: "runtime_cleanup_command";
  operation: RuntimeCleanupOperation | "broker_process_stop";
  stage: RuntimeDiagnosticStage;
  attempt?: number;
  result: "removed" | "failed" | "closed" | "killed";
  causeCode?: RuntimeDiagnosticCode;
  durationMs: number;
  timeoutMs?: number;
};

export type RuntimeCleanupCommandLogWriter = (event: RuntimeCleanupCommandLogEvent) => void;

/** Escritor por defecto: stderr, una línea JSON. Un fallo del escritor no cambia la limpieza. */
export function writeRuntimeCleanupCommandLog(event: RuntimeCleanupCommandLogEvent): void {
  try {
    process.stderr.write(`${JSON.stringify(event)}\n`);
  } catch {
    // Logging must not alter cleanup.
  }
}

export type RuntimeCleanupDockerCommand = (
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

export async function removeContainer(
  dockerBinary: string,
  containerName: string,
  dockerSocketPath: string,
  stage: RuntimeDiagnosticStage,
  diagnostic: RuntimeDiagnosticWriter,
  runDocker: RuntimeCleanupDockerCommand,
  log: RuntimeCleanupCommandLogWriter = writeRuntimeCleanupCommandLog,
): Promise<boolean> {
  // Idempotente: «no such container» o «removal ... is already in progress» (un rm anterior sigue borrándolo) = eliminado.
  return runDockerCleanup(
    dockerBinary,
    ["rm", "--force", containerName],
    dockerSocketPath,
    /\bno such container:|\bremoval of container\b.*\bis already in progress\b/iu,
    stage,
    diagnostic,
    runDocker,
    DOCKER_CLEANUP_CONTAINER_TIMEOUT_MS,
    log,
  );
}

export async function removeVolume(
  dockerBinary: string,
  volumeName: string,
  dockerSocketPath: string,
  diagnostic: RuntimeDiagnosticWriter,
  runDocker: RuntimeCleanupDockerCommand,
  log: RuntimeCleanupCommandLogWriter = writeRuntimeCleanupCommandLog,
): Promise<boolean> {
  return runDockerCleanup(
    dockerBinary,
    ["volume", "rm", volumeName],
    dockerSocketPath,
    /\bno such volume\b/iu,
    "volume_cleanup",
    diagnostic,
    runDocker,
    DOCKER_CLEANUP_COMMAND_TIMEOUT_MS,
    log,
  );
}

export async function removeNetwork(
  dockerBinary: string,
  networkName: string,
  dockerSocketPath: string,
  diagnostic: RuntimeDiagnosticWriter,
  runDocker: RuntimeCleanupDockerCommand,
  log: RuntimeCleanupCommandLogWriter = writeRuntimeCleanupCommandLog,
): Promise<boolean> {
  return runDockerCleanup(
    dockerBinary,
    ["network", "rm", networkName],
    dockerSocketPath,
    /not found|no such network/iu,
    "executor_container_cleanup",
    diagnostic,
    runDocker,
    DOCKER_CLEANUP_COMMAND_TIMEOUT_MS,
    log,
  );
}

export async function runDockerCleanup(
  dockerBinary: string,
  args: string[],
  dockerSocketPath: string,
  absentResourcePattern: RegExp,
  stage: RuntimeDiagnosticStage,
  diagnostic: RuntimeDiagnosticWriter,
  runDocker: RuntimeCleanupDockerCommand,
  timeoutMs = DOCKER_CLEANUP_COMMAND_TIMEOUT_MS,
  log: RuntimeCleanupCommandLogWriter = writeRuntimeCleanupCommandLog,
): Promise<boolean> {
  let lastCauseCode: RuntimeDiagnosticCode;
  const operation = cleanupOperationOf(args);
  for (let attempt = 0; attempt < DOCKER_CLEANUP_ATTEMPTS; attempt += 1) {
    const startedAt = performance.now();
    try {
      await runDocker(
        dockerBinary,
        args,
        undefined,
        undefined,
        undefined,
        false,
        timeoutMs,
        dockerSocketPath,
        absentResourcePattern,
      );
      logCleanupCommand(log, { operation, stage, attempt: attempt + 1, result: "removed", durationMs: elapsedMs(startedAt), timeoutMs });
      return true;
    } catch (error) {
      lastCauseCode = getRuntimeDiagnosticCode(error);
      logCleanupCommand(log, {
        operation, stage, attempt: attempt + 1, result: "failed", causeCode: lastCauseCode, durationMs: elapsedMs(startedAt), timeoutMs,
      });
      if (attempt + 1 === DOCKER_CLEANUP_ATTEMPTS) {
        diagnostic({
          type: "runtime_diagnostic",
          stage,
          code: "runtime_cleanup_failed",
          attempt: attempt + 1,
          causeCode: lastCauseCode,
          operation,
          timeoutMs,
        });
        return false;
      }
      diagnostic({
        type: "runtime_diagnostic",
        stage,
        code: "runtime_cleanup_retry",
        attempt: attempt + 1,
        causeCode: lastCauseCode,
        operation,
        timeoutMs,
      });
      await new Promise((resolve) => setTimeout(resolve, DOCKER_CLEANUP_RETRY_DELAY_MS));
    }
  }
  return false;
}

export function waitForChildClose(
  child: ChildProcessWithoutNullStreams,
  timeoutMs: number,
): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(false);
    }, timeoutMs);
    child.once("close", () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

export function isBrokerCleanupComplete(containerRemoved: boolean, processClosed: boolean): boolean {
  return containerRemoved || processClosed;
}

/** Escribe la línea de diagnóstico de un comando de limpieza; sin nombres de recursos. */
export function logCleanupCommand(
  log: RuntimeCleanupCommandLogWriter,
  event: {
    operation: RuntimeCleanupCommandLogEvent["operation"];
    stage: RuntimeDiagnosticStage;
    attempt?: number;
    result: RuntimeCleanupCommandLogEvent["result"];
    causeCode?: RuntimeDiagnosticCode;
    durationMs: number;
    timeoutMs?: number;
  },
): void {
  try {
    log({ type: "runtime_cleanup_command", ...event, durationMs: Math.round(event.durationMs) });
  } catch {
    // Logging must not alter cleanup.
  }
}

function elapsedMs(startedAt: number): number {
  return performance.now() - startedAt;
}

/** Nombre cerrado de la operación de limpieza, derivado de los argumentos conocidos (sin valores). */
function cleanupOperationOf(args: readonly string[]): RuntimeCleanupOperation {
  if (args[0] === "rm") return "container_rm";
  if (args[0] === "network" && args[1] === "rm") return "network_rm";
  if (args[0] === "volume" && args[1] === "rm") return "volume_rm";
  return "docker_command";
}
