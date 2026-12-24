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

/**
 * Presupuesto total de un borrado de contenedor: el peor caso de `DOCKER_CLEANUP_ATTEMPTS` intentos con su timeout
 * (3 × 10 s; antes además 2 × 100 ms de espera, 30,2 s). Ningún intento ni espera lo supera.
 */
export const DOCKER_CLEANUP_CONTAINER_BUDGET_MS = DOCKER_CLEANUP_CONTAINER_TIMEOUT_MS * DOCKER_CLEANUP_ATTEMPTS;
/** Espera entre reintentos mientras el daemon sigue borrando («removal ... is already in progress» o timeout del CLI). */
export const DOCKER_CLEANUP_IN_PROGRESS_POLL_MS = 1_000;

// Solo la ausencia confirmada por el daemon cuenta como eliminado. «in progress» y timeouts no confirman nada.
const CONTAINER_ABSENT_PATTERN = /\bno such container:/iu;

/**
 * Borra un contenedor con `rm --force` y devuelve true solo si el daemon confirma que ya no existe
 * («no such container» en un reintento, o un `rm` con éxito). Ante «in progress» o timeout reintenta
 * hasta agotar el presupuesto; si no se confirma, devuelve false y emite `runtime_cleanup_failed`.
 */
export async function removeContainer(
  dockerBinary: string,
  containerName: string,
  dockerSocketPath: string,
  stage: RuntimeDiagnosticStage,
  diagnostic: RuntimeDiagnosticWriter,
  runDocker: RuntimeCleanupDockerCommand,
  log: RuntimeCleanupCommandLogWriter = writeRuntimeCleanupCommandLog,
): Promise<boolean> {
  const operation: RuntimeCleanupOperation = "container_rm";
  const startedAt = Date.now();
  const elapsedMs = (): number => Date.now() - startedAt;
  let lastCauseCode: RuntimeDiagnosticCode = "docker_runtime_command_failed";
  let attempt = 0;
  for (;;) {
    attempt += 1;
    const remainingMs = DOCKER_CLEANUP_CONTAINER_BUDGET_MS - elapsedMs();
    if (remainingMs <= 0) break;
    const timeoutMs = Math.min(DOCKER_CLEANUP_CONTAINER_TIMEOUT_MS, remainingMs);
    const attemptStartedAt = performance.now();
    try {
      await runDocker(
        dockerBinary,
        ["rm", "--force", containerName],
        undefined,
        undefined,
        undefined,
        false,
        timeoutMs,
        dockerSocketPath,
        CONTAINER_ABSENT_PATTERN,
      );
      // Resolución DG4 + DG2: se registra cada intento (sin nombres de recurso). Solo un rm con éxito confirma.
      logCleanupCommand(log, { operation, stage, attempt, result: "removed", durationMs: performance.now() - attemptStartedAt, timeoutMs });
      return true;
    } catch (error) {
      lastCauseCode = getRuntimeDiagnosticCode(error);
      logCleanupCommand(log, {
        operation, stage, attempt, result: "failed", causeCode: lastCauseCode, durationMs: performance.now() - attemptStartedAt, timeoutMs,
      });
    }
    // Fallos transitorios (el daemon sigue borrando o el CLI venció su timeout): sondeo dentro del presupuesto.
    // Cualquier otro fallo mantiene los reintentos rápidos y acotados por intentos de siempre.
    const transient = lastCauseCode === "docker_removal_in_progress" || lastCauseCode === "docker_command_timeout";
    if (!transient && attempt >= DOCKER_CLEANUP_ATTEMPTS) break;
    const waitMs = transient
      ? Math.min(DOCKER_CLEANUP_IN_PROGRESS_POLL_MS, DOCKER_CLEANUP_CONTAINER_BUDGET_MS - elapsedMs())
      : DOCKER_CLEANUP_RETRY_DELAY_MS;
    if (waitMs <= 0) break;
    diagnostic({
      type: "runtime_diagnostic", stage, code: "runtime_cleanup_retry", attempt, causeCode: lastCauseCode,
      operation, timeoutMs,
    });
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  diagnostic({
    type: "runtime_diagnostic", stage, code: "runtime_cleanup_failed", attempt, causeCode: lastCauseCode,
    operation, timeoutMs: DOCKER_CLEANUP_CONTAINER_TIMEOUT_MS,
  });
  return false;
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
