import { randomUUID } from "node:crypto";
import { createConnection } from "node:net";
import { normalizeHostname, parseScanTargetUrl } from "@desarrolloseguro/core";
import type { ScanRunInput } from "@desarrolloseguro/persistence";
import {
  MAX_EXECUTOR_REQUEST_BYTES,
  MAX_EXECUTOR_RESPONSE_BYTES,
  parseTransportV1ExecutorRequest,
  parseTransportV1ExecutorResponse,
  type TransportV1ExecutorRequest,
} from "./transport-v1-executor-protocol.js";
import type { TransportV1ScanJob } from "./transport-v1-executor.js";
import type { ScanExecutor } from "./scan-job-processor.js";
import { RUNTIME_COORDINATOR_BUSY_RETRY_BUDGET_MS, RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS } from "./runtime-coordinator-timeouts.js";
import {
  RUNTIME_COORDINATOR_BUSY_MESSAGE,
  RUNTIME_COORDINATOR_BUSY_RETRY_INTERVAL_MS,
  isRuntimeCoordinatorBusyPayload,
  waitBeforeBusyRetry,
} from "./runtime-coordinator-busy.js";
import { readRuntimeCoordinatorSocketTrust } from "./runtime-coordinator-socket-trust.js";
import { parsePublicAuditProgressEvent, parseScanFailureDiagnostic, type PublicAuditProgressEvent, type ScanFailureDiagnostic } from "@desarrolloseguro/core";
import { attachScanFailureDiagnostic } from "./runtime-diagnostics.js";
import { parsePublicAuditV2NetworkProgressLine, type PublicAuditV2NetworkPhaseEvent } from "./public-audit-v2-network-progress-line.js";

export type RuntimeCoordinatorExecutorOptions = {
  socketPath: string;
  expectedSocketUid: number;
  expectedSocketGid: number;
  timeoutMs?: number;
  /** Espera máxima ante la línea «slot ocupado». Por defecto, RUNTIME_COORDINATOR_BUSY_RETRY_BUDGET_MS. */
  busyRetryBudgetMs?: number;
  /** Destino del diagnóstico de respuesta inválida. Por defecto, una línea JSON en stderr. */
  writeShape?: RuntimeCoordinatorExecutorShapeWriter;
};

/**
 * Diagnóstico de `executor_response_invalid`: motivo cerrado, número de bytes y de líneas, y clase de cada línea.
 * Nunca lleva contenido, valores, hosts ni identificadores.
 */
export type RuntimeCoordinatorExecutorShapeEvent = {
  type: "runtime_coordinator_exchange_shape";
  reason: string;
  bytes: number;
  lines: number;
  lineKinds: string[];
};

export type RuntimeCoordinatorExecutorShapeWriter = (event: RuntimeCoordinatorExecutorShapeEvent) => void;

function writeExecutorShapeLog(event: RuntimeCoordinatorExecutorShapeEvent): void {
  try {
    process.stderr.write(`${JSON.stringify(event)}\n`);
  } catch {
    // El diagnóstico no altera la ejecución.
  }
}

export type PublicAuditCaptureReadyEventV1 = {
  analysisId: string;
  requestId: string;
};

/**
 * Calls a separately managed runtime supervisor over a protected Unix socket.
 * The worker sends only a hostname and profile; it never receives Docker access.
 */
export class RuntimeCoordinatorExecutor implements ScanExecutor {
  private readonly timeoutMs: number;
  private readonly busyRetryBudgetMs: number;

  constructor(private readonly options: RuntimeCoordinatorExecutorOptions) {
    this.timeoutMs = options.timeoutMs ?? RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS;
    this.busyRetryBudgetMs = options.busyRetryBudgetMs ?? RUNTIME_COORDINATOR_BUSY_RETRY_BUDGET_MS;
    if (
      options.socketPath.length === 0 ||
      !Number.isSafeInteger(options.expectedSocketUid) ||
      options.expectedSocketUid < 0 ||
      !Number.isSafeInteger(options.expectedSocketGid) ||
      options.expectedSocketGid < 0 ||
      !Number.isSafeInteger(this.timeoutMs) ||
      this.timeoutMs < 1 ||
      !Number.isSafeInteger(this.busyRetryBudgetMs) ||
      this.busyRetryBudgetMs < 0
    ) {
      throw new Error("runtime_coordinator_config_invalid");
    }
  }

  async execute(
    job: TransportV1ScanJob,
    signal: AbortSignal,
    onProgress?: (event: PublicAuditProgressEvent) => Promise<void>,
  ): Promise<
    Omit<ScanRunInput, "jobId" | "leaseToken" | "hostname" | "profileVersion">
  > {
    return this.executeRequest(job, signal, onProgress);
  }

  /**
   * Ejecución de red del procesador V2 (E-2b): pide progreso de Localizar y Visitar. Las líneas llegan en curso
   * y se validan frente a la petición; sin pedirlas, el coordinador no las envía.
   */
  async executeWithNetworkProgress(
    job: TransportV1ScanJob,
    signal: AbortSignal,
    onNetworkPhase?: (event: PublicAuditV2NetworkPhaseEvent) => void,
  ): Promise<
    Omit<ScanRunInput, "jobId" | "leaseToken" | "hostname" | "profileVersion">
  > {
    // La etapa de red de la V2 solo consume las sondas: no necesita la observación de privacidad de la V1.
    return this.executeRequest(job, signal, undefined, undefined, onNetworkPhase, true);
  }

  /** Executes an explicitly public request and waits for its correlated rendezvous signal. */
  async executeWithPublicAuditCaptureReady(
    job: TransportV1ScanJob,
    analysisId: string,
    signal: AbortSignal,
    onCaptureReady: (event: PublicAuditCaptureReadyEventV1) => Promise<void>,
    onProgress?: (event: PublicAuditProgressEvent) => Promise<void>,
  ): Promise<
    Omit<ScanRunInput, "jobId" | "leaseToken" | "hostname" | "profileVersion">
  > {
    if (typeof onCaptureReady !== "function") throw new Error("executor_request_invalid");
    return this.executeRequest(job, signal, onProgress, { analysisId, onCaptureReady });
  }

  private async executeRequest(
    job: TransportV1ScanJob,
    signal: AbortSignal,
    onProgress?: (event: PublicAuditProgressEvent) => Promise<void>,
    captureReady?: { analysisId: string; onCaptureReady: (event: PublicAuditCaptureReadyEventV1) => Promise<void> },
    onNetworkPhase?: (event: PublicAuditV2NetworkPhaseEvent) => void,
    skipPrivacyObservation = false,
  ): Promise<
    Omit<ScanRunInput, "jobId" | "leaseToken" | "hostname" | "profileVersion">
  > {
    if (signal.aborted) throw new Error("request_aborted");
    let request: TransportV1ExecutorRequest;
    try {
      request = parseTransportV1ExecutorRequest({
        protocolVersion: 1,
        requestId: randomUUID(),
        hostname: normalizeHostname(job.hostname),
        profileVersion: job.profileVersion,
        ...(captureReady ? { publicAuditAnalysisId: captureReady.analysisId } : {}),
        ...(onNetworkPhase ? { networkProgress: true } : {}),
        ...(skipPrivacyObservation ? { skipPrivacyObservation: true } : {}),
        ...(job.profileVersion === "domain-v5" && job.targetUrl !== null ? { targetUrl: job.targetUrl } : {}),
      });
    } catch {
      throw new Error("executor_request_invalid");
    }
    const serializedRequest = `${JSON.stringify(request)}\n`;
    if (Buffer.byteLength(serializedRequest) > MAX_EXECUTOR_REQUEST_BYTES) {
      throw new Error("executor_request_invalid");
    }

    // Solo la línea explícita de ocupado reintenta: el coordinador la envía antes de aceptar la petición,
    // así que el reintento no repite ninguna ejecución. Cualquier otro cierre sigue fallando como hasta ahora.
    const deadline = Date.now() + this.busyRetryBudgetMs;
    for (;;) {
      await this.assertReady();
      const outcome = await this.exchange(request, serializedRequest, signal, onProgress, captureReady?.onCaptureReady, onNetworkPhase).then(
        (result) => ({ result, busy: false as const }),
        (error: unknown) => {
          if (error instanceof Error && error.message === RUNTIME_COORDINATOR_BUSY_MESSAGE) return { busy: true as const };
          throw error;
        },
      );
      if (!outcome.busy) return outcome.result;
      if (signal.aborted) throw new Error("request_aborted");
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        throw failure("coordinator_unavailable", "executor", "runtime_coordinator_unavailable");
      }
      await waitBeforeBusyRetry(Math.min(RUNTIME_COORDINATOR_BUSY_RETRY_INTERVAL_MS, remainingMs), signal);
    }
  }

  async assertReady(): Promise<void> {
    const trust = await readRuntimeCoordinatorSocketTrust(this.options);
    if (trust === "unavailable") {
      throw failure("coordinator_unavailable", "executor", "runtime_coordinator_unavailable");
    }
    if (trust === "untrusted") {
      throw failure("coordinator_socket_untrusted", "executor", "runtime_coordinator_socket_untrusted");
    }
  }

  private exchange(
    request: TransportV1ExecutorRequest,
    serializedRequest: string,
    signal: AbortSignal,
    onProgress?: (event: PublicAuditProgressEvent) => Promise<void>,
    onCaptureReady?: (event: PublicAuditCaptureReadyEventV1) => Promise<void>,
    onNetworkPhase?: (event: PublicAuditV2NetworkPhaseEvent) => void,
  ): Promise<
    Omit<ScanRunInput, "jobId" | "leaseToken" | "hostname" | "profileVersion">
  > {
    return new Promise((resolve, reject) => {
      const socket = createConnection(this.options.socketPath);
      let settled = false;
      let receivedBytes = 0;
      let pending = Buffer.alloc(0);
      let progressChain = Promise.resolve();
      let responsePayload: unknown;
      let captureReadyReceived = false;
      const lineKinds: string[] = [];
      let shapeReason = "unclassified";
      const writeShape = this.options.writeShape ?? writeExecutorShapeLog;
      const timer = setTimeout(() => finishWithError(
        "coordinator_unavailable",
        diagnostic("executor", "runtime_coordinator_unavailable"),
      ), this.timeoutMs);
      const onAbort = () => finishWithError("request_aborted");
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
      };
      const finishWithError = (code: string, failureDiagnostic?: ScanFailureDiagnostic) => {
        if (settled) return;
        settled = true;
        cleanup();
        socket.destroy();
        if (failureDiagnostic?.code === "executor_response_invalid") {
          writeShape({
            type: "runtime_coordinator_exchange_shape",
            reason: shapeReason,
            bytes: receivedBytes,
            lines: lineKinds.length,
            lineKinds: [...lineKinds],
          });
        }
        const error = new Error(code);
        if (failureDiagnostic !== undefined) {
          attachScanFailureDiagnostic(error, {
            type: "runtime_diagnostic",
            ...failureDiagnostic,
          });
        }
        reject(error);
      };

      const consumePayload = async (payload: unknown, text: string): Promise<void> => {
        if (isRuntimeCoordinatorBusyPayload(payload)) {
          lineKinds.push("busy");
          throw new Error(RUNTIME_COORDINATOR_BUSY_MESSAGE);
        }

        if (hasNetworkProgressField(payload)) {
          lineKinds.push("network_progress");
          if (!onNetworkPhase) {
            shapeReason = "network_progress_without_receiver";
            throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
          }
          let event: PublicAuditV2NetworkPhaseEvent;
          try {
            event = parsePublicAuditV2NetworkProgressLine(text, request.requestId);
          } catch {
            shapeReason = "network_progress_invalid";
            throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
          }
          // Un error del emisor de secuencia sale tal cual: el procesador de red lo distingue de un fallo del informe.
          onNetworkPhase(event);
          return;
        }

        if (hasPublicAuditCaptureReadyField(payload)) {
          lineKinds.push("capture_ready");
          const ready = parsePublicAuditCaptureReadyMessage(payload, request.requestId, request.publicAuditAnalysisId);
          if (!onCaptureReady || !ready || captureReadyReceived) {
            shapeReason = !onCaptureReady ? "capture_ready_without_receiver" : !ready ? "capture_ready_invalid" : "capture_ready_repeated";
            throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
          }
          captureReadyReceived = true;
          try {
            await onCaptureReady(ready);
          } catch {
            throw failure("executor_failed", "scan_runtime_executor", "executor_application_failed");
          }
          return;
        }

        if (isProgressMessage(payload, request.requestId)) {
          lineKinds.push("progress");
          const event = parsePublicAuditProgressEvent(payload.progressEvent);
          if (!event) {
            shapeReason = "progress_invalid";
            throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
          }
          try {
            await onProgress?.(event);
          } catch {
            throw failure("executor_failed", "scan_runtime_executor", "executor_application_failed");
          }
          return;
        }

        lineKinds.push("response");
        if (responsePayload !== undefined) {
          shapeReason = "response_repeated";
          throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
        }
        if (onCaptureReady && !captureReadyReceived) {
          shapeReason = "response_before_capture_ready";
          throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
        }
        responsePayload = payload;
      };

      signal.addEventListener("abort", onAbort, { once: true });
      socket.once("connect", () => socket.write(serializedRequest));
      socket.on("data", (chunk: Buffer) => {
        receivedBytes += chunk.byteLength;
        if (receivedBytes > MAX_EXECUTOR_RESPONSE_BYTES) {
          shapeReason = "response_too_large";
          finishWithError("transport_failed", diagnostic("response_validation", "executor_response_invalid"));
          return;
        }
        pending = Buffer.concat([pending, chunk]);
        let newline = pending.indexOf(0x0a);
        while (newline >= 0) {
          const line = pending.subarray(0, newline).toString("utf8");
          pending = pending.subarray(newline + 1);
          progressChain = progressChain.then(async () => {
            let payload: unknown;
            try {
              payload = JSON.parse(line) as unknown;
            } catch {
              lineKinds.push("json_invalid");
              shapeReason = "line_json_invalid";
              throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
            }
            await consumePayload(payload, line);
          }).catch((error: unknown) => {
            // Ocupado no es una respuesta inválida: sin diagnóstico de forma (el reintento lo reconoce por su código).
            if (error instanceof Error && error.message === RUNTIME_COORDINATOR_BUSY_MESSAGE) {
              finishWithError(RUNTIME_COORDINATOR_BUSY_MESSAGE);
              return;
            }
            const attached = error instanceof Error && "scanFailureDiagnostic" in error
              ? parseScanFailureDiagnostic(error.scanFailureDiagnostic)
              : null;
            finishWithError(
              error instanceof Error ? error.message : "executor_response_invalid",
              attached ?? diagnostic("response_validation", "executor_response_invalid"),
            );
          });
          newline = pending.indexOf(0x0a);
        }
      });
      socket.on("error", () => finishWithError(
        "coordinator_unavailable",
        diagnostic("executor", "runtime_coordinator_unavailable"),
      ));
      socket.once("end", async () => {
        if (settled) return;
        try {
          await progressChain;
          if (settled) return;
          const finalLine = pending.toString("utf8").trim();
          if (finalLine.length > 0) {
            let payload: unknown;
            try {
              payload = JSON.parse(finalLine) as unknown;
            } catch {
              lineKinds.push("json_invalid");
              shapeReason = "final_line_json_invalid";
              throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
            }
            await consumePayload(payload, finalLine);
          }
          if (responsePayload === undefined) {
            shapeReason = "no_response";
            throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
          }
          shapeReason = "response_invalid";
          const response = parseTransportV1ExecutorResponse(
            responsePayload,
            request.requestId,
            request.profileVersion,
            request.targetUrl ? parseScanTargetUrl(request.targetUrl).targetPath : "/",
          );
          if ("errorCode" in response) {
            finishWithError(
              response.errorCode === "request_invalid"
                ? "transport_failed"
                : response.errorCode,
              response.failureDiagnostic,
            );
            return;
          }
          settled = true;
          cleanup();
          resolve(response.result);
        } catch (error: unknown) {
          if (error instanceof Error && error.message === RUNTIME_COORDINATOR_BUSY_MESSAGE) {
            finishWithError(RUNTIME_COORDINATOR_BUSY_MESSAGE);
            return;
          }
          const attached = error instanceof Error && "scanFailureDiagnostic" in error
            ? parseScanFailureDiagnostic(error.scanFailureDiagnostic)
            : null;
          finishWithError(
            "transport_failed",
            attached ?? diagnostic("response_validation", "executor_response_invalid"),
          );
        }
      });
      if (signal.aborted) {
        onAbort();
        return;
      }
    });
  }
}

function diagnostic(
  stage: "executor" | "response_validation" | "scan_runtime_executor",
  code: "runtime_coordinator_unavailable" | "runtime_coordinator_socket_untrusted" | "executor_response_invalid" | "executor_application_failed",
): ScanFailureDiagnostic {
  return { stage, code };
}

function failure(
  message: string,
  stage: "executor" | "response_validation" | "scan_runtime_executor",
  code: "runtime_coordinator_unavailable" | "runtime_coordinator_socket_untrusted" | "executor_response_invalid" | "executor_application_failed",
): Error {
  const error = new Error(message);
  return attachScanFailureDiagnostic(error, {
    type: "runtime_diagnostic",
    stage,
    code,
  });
}

function isProgressMessage(value: unknown, requestId: string): value is { progressEvent: unknown } {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    (value as Record<string, unknown>).protocolVersion === 1 &&
    (value as Record<string, unknown>).requestId === requestId &&
    Object.hasOwn(value, "progressEvent");
}

/** Línea de progreso de red (E-2b): lleva `progress`, nunca la respuesta final. */
function hasNetworkProgressField(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.hasOwn(value, "progress");
}

function hasPublicAuditCaptureReadyField(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.hasOwn(value, "publicAuditCaptureReady");
}

function parsePublicAuditCaptureReadyMessage(
  value: unknown,
  requestId: string,
  analysisId: string | undefined,
): PublicAuditCaptureReadyEventV1 | null {
  if (
    analysisId === undefined ||
    typeof value !== "object" || value === null || Array.isArray(value) ||
    Reflect.ownKeys(value).length !== 3 ||
    !Object.hasOwn(value, "protocolVersion") ||
    !Object.hasOwn(value, "requestId") ||
    !Object.hasOwn(value, "publicAuditCaptureReady")
  ) return null;

  const message = value as Record<string, unknown>;
  const ready = message.publicAuditCaptureReady;
  if (
    message.protocolVersion !== 1 ||
    message.requestId !== requestId ||
    typeof ready !== "object" || ready === null || Array.isArray(ready) ||
    Reflect.ownKeys(ready).length !== 1 ||
    !Object.hasOwn(ready, "analysisId") ||
    (ready as Record<string, unknown>).analysisId !== analysisId
  ) return null;

  return { analysisId, requestId };
}
