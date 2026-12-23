import { isNetworkProbeFailureList, type NetworkProbeFailure } from "./transport-v1-probe-failure-contract.js";
import {
  SCAN_FAILURE_DIAGNOSTIC_CODES,
  SCAN_FAILURE_DIAGNOSTIC_STAGES,
  parseScanFailureDiagnostic,
  type ScanFailureDiagnostic,
} from "@desarrolloseguro/core";

export const RUNTIME_DIAGNOSTIC_STAGES = SCAN_FAILURE_DIAGNOSTIC_STAGES;

export const RUNTIME_DIAGNOSTIC_CODES = SCAN_FAILURE_DIAGNOSTIC_CODES;

export type RuntimeDiagnosticStage = (typeof RUNTIME_DIAGNOSTIC_STAGES)[number];
export type RuntimeDiagnosticCode = (typeof RUNTIME_DIAGNOSTIC_CODES)[number];

/** Operaciones Docker de limpieza con nombre cerrado; nunca el comando completo ni sus argumentos. */
export const RUNTIME_CLEANUP_OPERATIONS = ["container_rm", "network_rm", "volume_rm", "docker_command"] as const;
export type RuntimeCleanupOperation = (typeof RUNTIME_CLEANUP_OPERATIONS)[number];

export type RuntimeDiagnosticEvent = {
  type: "runtime_diagnostic";
  stage: RuntimeDiagnosticStage;
  code: RuntimeDiagnosticCode;
  attempt?: number;
  causeCode?: RuntimeDiagnosticCode;
  probeFailures?: NetworkProbeFailure[];
  /** Solo en la limpieza: nombre cerrado de la operación Docker que falló. */
  operation?: RuntimeCleanupOperation;
  /** Solo en la limpieza: timeout configurado de esa operación, en milisegundos. */
  timeoutMs?: number;
  /** Identificadores de la petición V2 que causó el diagnóstico (UUID); nunca contenido. */
  requestId?: string;
  jobId?: string;
};

export type RuntimeDiagnosticWriter = (event: RuntimeDiagnosticEvent) => void;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
export type RuntimeDiagnosticSink = (line: string) => void;

export function readScanFailureDiagnostic(error: unknown): ScanFailureDiagnostic | null {
  if (!(error instanceof Error) || !("scanFailureDiagnostic" in error)) return null;
  const value: unknown = error.scanFailureDiagnostic;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return parseScanFailureDiagnostic(value);
}

export function attachScanFailureDiagnostic<T extends Error>(
  error: T,
  diagnostic: RuntimeDiagnosticEvent | null | undefined,
): T {
  if (diagnostic && isSafeRuntimeDiagnosticEvent(diagnostic)) {
    Object.defineProperty(error, "scanFailureDiagnostic", {
      value: toScanFailureDiagnostic(diagnostic),
      enumerable: false,
    });
  }
  return error;
}

/** Tags an exception at the worker composition boundary without replacing a lower-level diagnosis. */
export async function withScanFailureStage<T>(
  stage: RuntimeDiagnosticStage,
  operation: () => T | Promise<T>,
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (readScanFailureDiagnostic(error)) throw error;
    const failure = new Error("executor_failed", { cause: error });
    const code = readSafeWorkerFailureCode(error);
    attachScanFailureDiagnostic(failure, {
      type: "runtime_diagnostic",
      stage,
      code,
    });
    throw failure;
  }
}

function readSafeWorkerFailureCode(error: unknown): RuntimeDiagnosticCode {
  const message = error instanceof Error ? error.message : "";
  if (RUNTIME_DIAGNOSTIC_CODES.includes(message as RuntimeDiagnosticCode) &&
      (message.startsWith("provider_catalog_") || message.startsWith("invalid_provider_catalog_"))) {
    return message as RuntimeDiagnosticCode;
  }
  if (isPostgresError(error) && error.code === "23505") return "database_unique_constraint_failed";
  if (isPostgresError(error) && error.code === "23514") return "database_check_constraint_failed";
  return "executor_application_failed";
}

function isPostgresError(error: unknown): error is Error & { code: string } {
  return error instanceof Error && "code" in error && typeof error.code === "string";
}

export function toScanFailureDiagnostic(event: RuntimeDiagnosticEvent): ScanFailureDiagnostic {
  return {
    stage: event.stage,
    code: event.code,
    ...(event.probeFailures ? { probeFailures: event.probeFailures } : {}),
  };
}

/** Writes only allowlisted operational categories, never request or error payloads. */
export function createJsonLineRuntimeDiagnostic(
  write: RuntimeDiagnosticSink = (line) => process.stderr.write(line),
): RuntimeDiagnosticWriter {
  return (event) => {
    if (!isSafeRuntimeDiagnosticEvent(event)) return;
    try {
      const safeEvent: RuntimeDiagnosticEvent = {
        type: event.type,
        stage: event.stage,
        code: event.code,
        ...(event.attempt === undefined ? {} : { attempt: event.attempt }),
        ...(event.causeCode === undefined ? {} : { causeCode: event.causeCode }),
        ...(event.probeFailures === undefined ? {} : { probeFailures: event.probeFailures }),
        ...(event.operation === undefined ? {} : { operation: event.operation }),
        ...(event.timeoutMs === undefined ? {} : { timeoutMs: event.timeoutMs }),
        ...(event.requestId === undefined ? {} : { requestId: event.requestId }),
        ...(event.jobId === undefined ? {} : { jobId: event.jobId }),
      };
      write(`${JSON.stringify(safeEvent)}\n`);
    } catch {
      // Diagnostics must never change scan execution or cleanup behavior.
    }
  };
}

function isSafeRuntimeDiagnosticEvent(event: RuntimeDiagnosticEvent): boolean {
  return (
    event.type === "runtime_diagnostic" &&
    RUNTIME_DIAGNOSTIC_STAGES.includes(event.stage) &&
    RUNTIME_DIAGNOSTIC_CODES.includes(event.code) &&
    (event.causeCode === undefined || RUNTIME_DIAGNOSTIC_CODES.includes(event.causeCode)) &&
    (event.probeFailures === undefined || isNetworkProbeFailureList(event.probeFailures)) &&
    (event.operation === undefined || RUNTIME_CLEANUP_OPERATIONS.includes(event.operation)) &&
    (event.timeoutMs === undefined || (Number.isSafeInteger(event.timeoutMs) && event.timeoutMs >= 1 && event.timeoutMs <= 600_000)) &&
    (event.requestId === undefined || UUID_PATTERN.test(event.requestId)) &&
    (event.jobId === undefined || UUID_PATTERN.test(event.jobId)) &&
    (event.attempt === undefined || (
      Number.isSafeInteger(event.attempt) && event.attempt >= 1 && event.attempt <= 3
    ))
  );
}
