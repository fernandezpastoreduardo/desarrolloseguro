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
  );
}

export async function removeVolume(
  dockerBinary: string,
  volumeName: string,
  dockerSocketPath: string,
  diagnostic: RuntimeDiagnosticWriter,
  runDocker: RuntimeCleanupDockerCommand,
): Promise<boolean> {
  return runDockerCleanup(
    dockerBinary,
    ["volume", "rm", volumeName],
    dockerSocketPath,
    /\bno such volume\b/iu,
    "volume_cleanup",
    diagnostic,
    runDocker,
  );
}

export async function removeNetwork(
  dockerBinary: string,
  networkName: string,
  dockerSocketPath: string,
  diagnostic: RuntimeDiagnosticWriter,
  runDocker: RuntimeCleanupDockerCommand,
): Promise<boolean> {
  return runDockerCleanup(
    dockerBinary,
    ["network", "rm", networkName],
    dockerSocketPath,
    /not found|no such network/iu,
    "executor_container_cleanup",
    diagnostic,
    runDocker,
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
): Promise<boolean> {
  let lastCauseCode: RuntimeDiagnosticCode;
  const operation = cleanupOperationOf(args);
  for (let attempt = 0; attempt < DOCKER_CLEANUP_ATTEMPTS; attempt += 1) {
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
      return true;
    } catch (error) {
      lastCauseCode = getRuntimeDiagnosticCode(error);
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

/** Nombre cerrado de la operación de limpieza, derivado de los argumentos conocidos (sin valores). */
function cleanupOperationOf(args: readonly string[]): RuntimeCleanupOperation {
  if (args[0] === "rm") return "container_rm";
  if (args[0] === "network" && args[1] === "rm") return "network_rm";
  if (args[0] === "volume" && args[1] === "rm") return "volume_rm";
  return "docker_command";
}
