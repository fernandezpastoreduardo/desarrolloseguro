import { chmod, lstat, unlink } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { SCAN_FAILURE_CODES, type ScanFailureCode } from "@desarrolloseguro/core";
import type { ScanRunInput } from "@desarrolloseguro/persistence";
import {
  MAX_EXECUTOR_REQUEST_BYTES,
  MAX_EXECUTOR_RESPONSE_BYTES,
  parseTransportV1ExecutorRequest,
  parseTransportV1ExecutorResponse,
  type TransportV1ExecutorRequest,
} from "./transport-v1-executor-protocol.js";
import { parseScanTargetUrl } from "@desarrolloseguro/core";
import { readScanFailureDiagnostic } from "./runtime-diagnostics.js";
import { RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS } from "./runtime-coordinator-timeouts.js";
import type { PublicAuditProgressEvent } from "@desarrolloseguro/core";
import { prepareRuntimeCoordinatorSocket } from "./runtime-coordinator-socket-policy.js";
import { createRuntimeCoordinatorTraceWriter, type RuntimeCoordinatorTraceWriter } from "./runtime-coordinator-trace.js";
import type { PublicAuditCaptureRendezvousRegistrationV1 } from "./public-audit-capture-rendezvous-registry-v1.js";
import type { PublicAuditV2BrowserRunInput, PublicAuditV2BrowserRunResult } from "./public-audit-v2-browser-run-contract.js";
import type { PublicAuditV2BrowserPhaseEvent } from "./public-audit-v2-browser-progress-line.js";
import { serializePublicAuditV2NetworkProgressLine, type PublicAuditV2NetworkPhaseEvent } from "./public-audit-v2-network-progress-line.js";
import {
  dispatchPublicAuditV2BrowserRequest,
  isPublicAuditV2BrowserRequestText,
  publicAuditV2RequestKind,
} from "./runtime-coordinator-public-audit-v2-browser.js";
import { createRuntimeCoordinatorAdmission, type RuntimeCoordinatorRequestKind } from "./runtime-coordinator-admission.js";

const REQUEST_TIMEOUT_MS = 5_000;
const SOCKET_MODE = 0o660;

export type RuntimeCoordinatorRunner = {
  /** `onNetworkPhase` (E-2b) solo se usa si la petición pide progreso de red (`networkProgress`). */
  execute(
    request: TransportV1ExecutorRequest,
    signal: AbortSignal,
    onProgress?: (event: PublicAuditProgressEvent) => void,
    onNetworkPhase?: (event: PublicAuditV2NetworkPhaseEvent) => void,
  ): Promise<
    Omit<ScanRunInput, "jobId" | "leaseToken" | "hostname" | "profileVersion">
  >;
  /** Observación V2 con navegador (W5). Ausente: las peticiones V2 reciben `request_invalid` como antes. */
  observePublicAuditV2Browser?(
    input: PublicAuditV2BrowserRunInput,
    signal: AbortSignal,
    onPhase?: (event: PublicAuditV2BrowserPhaseEvent) => void,
  ): Promise<PublicAuditV2BrowserRunResult>;
};

/**
 * Diagnóstico de los slots de ejecución: adquisición, rechazo por ocupado y liberación con su duración.
 * Solo cuenta slots y tiempos; no lleva nombres de host, identificadores de petición ni rutas.
 */
export type RuntimeCoordinatorSlotLogEvent = {
  type: "runtime_coordinator_slot";
  event: "acquired" | "rejected_busy" | "released";
  active: number;
  heldMs?: number;
};

export type RuntimeCoordinatorSlotLogWriter = (event: RuntimeCoordinatorSlotLogEvent) => void;

function writeRuntimeCoordinatorSlotLog(event: RuntimeCoordinatorSlotLogEvent): void {
  try {
    process.stderr.write(`${JSON.stringify(event)}\n`);
  } catch {
    // Logging must not alter coordinator execution.
  }
}

/**
 * Diagnóstico de una petición aceptada que termina sin respuesta final escrita (DG4, LAB-04). Solo banderas:
 * sin identificadores, hosts ni contenido.
 */
export type RuntimeCoordinatorRequestClosedEvent = {
  type: "runtime_coordinator_request_closed";
  peerClosed: boolean;
  executionSettled: boolean;
  aborted: boolean;
  timedOut: boolean;
  socketDestroyed: boolean;
};

function writeRuntimeCoordinatorRequestClosedLog(event: RuntimeCoordinatorRequestClosedEvent): void {
  try {
    process.stderr.write(`${JSON.stringify(event)}\n`);
  } catch {
    // Logging must not alter coordinator execution.
  }
}

export type RuntimeCoordinatorServerOptions = {
  socketPath: string;
  socketUid: number;
  socketGid: number;
  executionTimeoutMs?: number;
  /** Ejecuciones a la vez (1 por defecto). Con 2 solo conviven observaciones de navegador que no miden rendimiento. */
  maxConcurrentJobs?: 1 | 2;
  writeTrace?: RuntimeCoordinatorTraceWriter;
  writeSlotLog?: RuntimeCoordinatorSlotLogWriter;
  registerPublicAuditCaptureRendezvous?: (input: {
    analysisId: string;
    hostname: string;
    requestId: string;
    signal: AbortSignal;
    deadlineAt: number;
  }) => PublicAuditCaptureRendezvousRegistrationV1 | null;
};

/** Serves one bounded runtime request over a protected Unix socket. */
export async function listenRuntimeCoordinator(
  options: RuntimeCoordinatorServerOptions,
  runner: RuntimeCoordinatorRunner,
): Promise<{ close: () => Promise<void> }> {
  if (
    process.platform === "win32" ||
    options.socketPath.length === 0 ||
    !Number.isSafeInteger(options.socketUid) ||
    options.socketUid < 0 ||
    !Number.isSafeInteger(options.socketGid) ||
    options.socketGid < 0 ||
    (options.executionTimeoutMs !== undefined &&
      (!Number.isSafeInteger(options.executionTimeoutMs) ||
        options.executionTimeoutMs < 1 ||
        options.executionTimeoutMs > RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS))
  ) {
    throw new Error("runtime_coordinator_config_invalid");
  }
  await prepareRuntimeCoordinatorSocket(options.socketPath, options.socketUid, options.socketGid);
  const server = createServer();
  const maxConcurrentJobs = options.maxConcurrentJobs ?? 1;
  const admission = createRuntimeCoordinatorAdmission(maxConcurrentJobs);
  const controllers = new Set<AbortController>();
  const clients = new Set<Socket>();
  const activeTasks = new Set<Promise<void>>();
  const executionTimeoutMs = options.executionTimeoutMs ?? RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS;
  const writeTrace = options.writeTrace ?? createRuntimeCoordinatorTraceWriter();
  const writeSlotLog = options.writeSlotLog ?? writeRuntimeCoordinatorSlotLog;
  server.on("connection", (socket) => {
    // Un cliente puede resetear la conexión (ECONNRESET/EPIPE). Sin escuchador, ese error tumba el proceso coordinador
    // entero y mata la ejecución en curso: se cierra solo esa conexión.
    socket.on("error", () => socket.destroy());
    let slot: { kind: RuntimeCoordinatorRequestKind; acquiredAt: number } | undefined;
    const acquireSlot = (kind: RuntimeCoordinatorRequestKind): boolean => {
      if (!admission.tryAcquire(kind)) {
        writeSlotLog({ type: "runtime_coordinator_slot", event: "rejected_busy", active: admission.active });
        // Línea explícita de ocupado: el cliente reintenta solo ante ella. Se drena la petición que llegue después.
        socket.resume();
        socket.end(`${JSON.stringify({ protocolVersion: 1, slot: "busy" })}\n`);
        return false;
      }
      slot = { kind, acquiredAt: performance.now() };
      writeSlotLog({ type: "runtime_coordinator_slot", event: "acquired", active: admission.active });
      return true;
    };
    // Con un slot se decide al conectar, sin leer la petición. Con dos hay que leerla para saber si admite compañía.
    if (maxConcurrentJobs === 1 && !acquireSlot("exclusive")) return;
    clients.add(socket);
    handleRequest(
      socket,
      runner,
      controllers,
      activeTasks,
      executionTimeoutMs,
      writeTrace,
      options.registerPublicAuditCaptureRendezvous,
      maxConcurrentJobs === 1 ? () => true : (requestText) => acquireSlot(publicAuditV2RequestKind(requestText)),
      () => {
        clients.delete(socket);
        if (!slot) return;
        admission.release(slot.kind);
        writeSlotLog({
          type: "runtime_coordinator_slot",
          event: "released",
          active: admission.active,
          heldMs: Math.round(performance.now() - slot.acquiredAt),
        });
        slot = undefined;
      },
    );
  });

  await listen(server, options.socketPath);
  try {
    await chmod(options.socketPath, SOCKET_MODE);
    const socket = await lstat(options.socketPath);
    if (
      !socket.isSocket() ||
      socket.uid !== options.socketUid ||
      socket.gid !== options.socketGid ||
      (socket.mode & 0o007) !== 0
    ) {
      throw new Error("runtime_coordinator_socket_untrusted");
    }
  } catch {
    await closeServer(server);
    await unlink(options.socketPath).catch(() => undefined);
    throw new Error("runtime_coordinator_socket_setup_failed");
  }

  let closing = false;
  return {
    close: async () => {
      if (closing) return;
      closing = true;
      for (const controller of controllers) controller.abort();
      for (const client of clients) client.destroy();
      await closeServer(server);
      await Promise.allSettled([...activeTasks]);
      await unlink(options.socketPath).catch(() => undefined);
    },
  };
}

function handleRequest(
  socket: Socket,
  runner: RuntimeCoordinatorRunner,
  controllers: Set<AbortController>,
  activeTasks: Set<Promise<void>>,
  executionTimeoutMs: number,
  writeTrace: RuntimeCoordinatorTraceWriter,
  registerPublicAuditCaptureRendezvous: RuntimeCoordinatorServerOptions["registerPublicAuditCaptureRendezvous"],
  admit: (requestText: string) => boolean,
  onClose: () => void,
): void {
  let receivedBytes = 0;
  const chunks: Buffer[] = [];
  const controller = new AbortController();
  controllers.add(controller);
  let completed = false;
  let dispatched = false;
  let executionSettled = false;
  let executionTimedOut = false;
  let publicAuditCaptureRegistration: PublicAuditCaptureRendezvousRegistrationV1 | undefined;
  let rendezvousFinalized = false;
  let rendezvousFinalization: Promise<void> | undefined;
  const timeout = setTimeout(() => {
    controller.abort();
    socket.destroy();
  }, REQUEST_TIMEOUT_MS);
  function markGenericRequestTerminal(): void {
    if (rendezvousFinalized) return;
    rendezvousFinalized = true;
    publicAuditCaptureRegistration?.markGenericTerminal();
  }
  function abortRendezvous(): Promise<void> {
    if (rendezvousFinalized) return rendezvousFinalization ?? Promise.resolve();
    rendezvousFinalized = true;
    if (!publicAuditCaptureRegistration) return Promise.resolve();
    rendezvousFinalization = Promise.resolve(publicAuditCaptureRegistration?.abort()).then(
      () => undefined,
      () => undefined,
    );
    return rendezvousFinalization;
  }
  let peerClosed = false;
  const finish = () => {
    if (completed) return;
    completed = true;
    clearTimeout(timeout);
    if (dispatched && !socket.writableEnded) {
      writeRuntimeCoordinatorRequestClosedLog({
        type: "runtime_coordinator_request_closed",
        peerClosed,
        executionSettled,
        aborted: controller.signal.aborted,
        timedOut: executionTimedOut,
        socketDestroyed: socket.destroyed,
      });
    }
    const finalize = () => {
      controllers.delete(controller);
      onClose();
    };
    if (rendezvousFinalization) void rendezvousFinalization.finally(finalize);
    else finalize();
  };
  socket.once("close", () => {
    peerClosed = true;
    if (!completed) {
      controller.abort();
      void abortRendezvous();
    }
    if (!dispatched || executionSettled) finish();
  });
  socket.on("data", (chunk) => {
    if (dispatched) {
      socket.destroy();
      return;
    }
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    receivedBytes += buffer.byteLength;
    if (receivedBytes > MAX_EXECUTOR_REQUEST_BYTES) {
      socket.destroy();
      return;
    }
    chunks.push(buffer);
    const requestBytes = Buffer.concat(chunks);
    const newline = requestBytes.indexOf(0x0a);
    if (newline < 0) return;
    if (newline !== requestBytes.byteLength - 1) {
      socket.destroy();
      return;
    }
    chunks.length = 0;
    chunks.push(requestBytes.subarray(0, newline));
    dispatchRequest();
  });
  socket.once("end", () => {
    if (!dispatched && !completed) socket.destroy();
  });

  function dispatchRequest(): void {
    if (dispatched || completed) return;
    dispatched = true;
    clearTimeout(timeout);
    const requestText = Buffer.concat(chunks).toString("utf8");
    if (!admit(requestText)) {
      executionSettled = true;
      return;
    }
    const observeV2Browser = runner.observePublicAuditV2Browser?.bind(runner);
    if (observeV2Browser && isPublicAuditV2BrowserRequestText(requestText)) {
      dispatchPublicAuditV2BrowserRequest({
        socket,
        requestText,
        observe: observeV2Browser,
        controller,
        executionTimeoutMs,
        activeTasks,
        onSettled: finish,
      });
      return;
    }
    let request: TransportV1ExecutorRequest;
    let input: unknown;
    try {
      input = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
      request = parseTransportV1ExecutorRequest(input);
    } catch {
      const requestId = getRequestId(input);
      if (requestId) sendFailure(socket, requestId, "request_invalid");
      else socket.destroy();
      return;
    }
    trace("request_accepted");
    /** Progreso de red (E-2b): una línea por evento, antes de la respuesta final y solo si la petición lo pide. */
    const writeNetworkPhase = (event: PublicAuditV2NetworkPhaseEvent): void => {
      if (socket.destroyed || controller.signal.aborted) return;
      socket.write(serializePublicAuditV2NetworkProgressLine(request.requestId, event));
    };
    if (request.publicAuditAnalysisId !== undefined) {
      if (!registerPublicAuditCaptureRendezvous) {
        trace("runner_failed", { stage: "executor", code: "executor_application_failed" });
        sendFailure(socket, request.requestId, "executor_failed", {
          stage: "executor",
          code: "executor_application_failed",
        });
        trace("response_sent", { stage: "executor", code: "executor_application_failed" });
        finish();
        return;
      }
      try {
        publicAuditCaptureRegistration = registerPublicAuditCaptureRendezvous({
          analysisId: request.publicAuditAnalysisId,
          hostname: request.hostname,
          requestId: request.requestId,
          signal: controller.signal,
          deadlineAt: Date.now() + executionTimeoutMs,
        }) ?? undefined;
        if (!publicAuditCaptureRegistration) throw new Error("public_audit_rendezvous_unavailable");
      } catch {
        trace("runner_failed", { stage: "executor", code: "executor_application_failed" });
        sendFailure(socket, request.requestId, "executor_failed", {
          stage: "executor",
          code: "executor_application_failed",
        });
        trace("response_sent", { stage: "executor", code: "executor_application_failed" });
        finish();
        return;
      }
    }
    const executionTimer = setTimeout(() => {
      executionTimedOut = true;
      controller.abort();
      void abortRendezvous().finally(() => {
        if (socket.destroyed) return;
        trace("response_sent", { stage: "executor", code: "runtime_execution_timeout" });
        sendFailure(socket, request.requestId, "executor_failed", {
          stage: "executor",
          code: "runtime_execution_timeout",
        });
      });
      trace("runner_failed", { stage: "executor", code: "runtime_execution_timeout" });
    }, executionTimeoutMs);
    const task = Promise.resolve()
      .then(() => {
        if (request.publicAuditAnalysisId !== undefined) {
          const readyLine = `${JSON.stringify({
            protocolVersion: 1,
            requestId: request.requestId,
            publicAuditCaptureReady: { analysisId: request.publicAuditAnalysisId },
          })}\n`;
          return new Promise<void>((resolve, reject) => {
            if (socket.destroyed || controller.signal.aborted) {
              reject(new Error("request_aborted"));
              return;
            }
            socket.write(readyLine, (error) => error ? reject(error) : resolve());
          }).then(() => {
            trace("runner_started");
            const runtimeRequest = { ...request };
            delete runtimeRequest.publicAuditAnalysisId;
            return runner.execute(runtimeRequest, controller.signal, (event) => {
              if (socket.destroyed || controller.signal.aborted) return;
              socket.write(`${JSON.stringify({ protocolVersion: 1, requestId: request.requestId, progressEvent: event })}\n`);
            }, writeNetworkPhase);
          });
        }
        trace("runner_started");
        return runner.execute(request, controller.signal, (event) => {
          if (socket.destroyed || controller.signal.aborted) return;
          socket.write(`${JSON.stringify({ protocolVersion: 1, requestId: request.requestId, progressEvent: event })}\n`);
        }, writeNetworkPhase);
      })
      .then(
        (result) => {
          executionSettled = true;
          clearTimeout(executionTimer);
          if (!executionTimedOut) trace("runner_completed");
          if (!controller.signal.aborted && !socket.destroyed) {
            let response: ReturnType<typeof parseTransportV1ExecutorResponse>;
            try {
              response = parseTransportV1ExecutorResponse(
                {
                  protocolVersion: 1,
                  requestId: request.requestId,
                  result: JSON.parse(JSON.stringify(result)) as unknown,
                },
                request.requestId,
                request.profileVersion,
                request.targetUrl ? parseScanTargetUrl(request.targetUrl).targetPath : "/",
              );
            } catch {
              const failureDiagnostic = { stage: "response_validation", code: "executor_response_invalid" } as const;
              trace("runner_failed", failureDiagnostic);
              void abortRendezvous().finally(() => {
                if (!socket.destroyed) {
                  sendFailure(socket, request.requestId, "executor_failed", { ...failureDiagnostic });
                  trace("response_sent", failureDiagnostic);
                }
                finish();
              });
              return;
            }
            const failureDiagnostic = sendResponse(socket, response);
            if (failureDiagnostic) {
              trace("runner_failed", failureDiagnostic);
              void abortRendezvous().finally(() => {
                if (!socket.destroyed) {
                  sendFailure(socket, request.requestId, "executor_failed", failureDiagnostic);
                  trace("response_sent", failureDiagnostic);
                }
                finish();
              });
              return;
            }
            trace("response_sent");
            markGenericRequestTerminal();
          }
          finish();
        },
        async (error: unknown) => {
          executionSettled = true;
          clearTimeout(executionTimer);
          const diagnostic = readScanFailureDiagnostic(error) ?? {
            stage: "executor" as const,
            code: "executor_application_failed" as const,
          };
          if (!executionTimedOut) trace("runner_failed", diagnostic);
          await abortRendezvous();
          if (!controller.signal.aborted && !socket.destroyed) {
            sendFailure(
              socket,
              request.requestId,
              getRuntimeFailureCode(error),
              diagnostic,
            );
            trace("response_sent", diagnostic);
          }
          finish();
        },
      )
      .catch(async (error: unknown) => {
        executionSettled = true;
        clearTimeout(executionTimer);
        const diagnostic = readScanFailureDiagnostic(error) ?? {
          stage: "executor" as const,
          code: "executor_application_failed" as const,
        };
        if (!executionTimedOut) trace("runner_failed", diagnostic);
        await abortRendezvous();
        if (!socket.destroyed) {
          sendFailure(
            socket,
            request.requestId,
            getRuntimeFailureCode(error),
            diagnostic,
          );
          trace("response_sent", diagnostic);
        }
        finish();
      })
      .finally(() => {
        activeTasks.delete(task);
      });
    activeTasks.add(task);

    function trace(
      phase: Parameters<RuntimeCoordinatorTraceWriter>[0]["phase"],
      failureDiagnostic?: { stage: string; code: string },
    ): void {
      writeTrace({
        type: "runtime_coordinator_trace",
        requestId: request.requestId,
        phase,
        ...(failureDiagnostic ? { failureDiagnostic } : {}),
      });
    }

  }
}

function sendResponse(
  socket: Socket,
  response: ReturnType<typeof parseTransportV1ExecutorResponse>,
): { stage: "response_validation"; code: "executor_response_too_large" } | null {
  const payload = Buffer.from(JSON.stringify(response));
  if (payload.byteLength > MAX_EXECUTOR_RESPONSE_BYTES) {
    const failureDiagnostic = {
      stage: "response_validation" as const,
      code: "executor_response_too_large" as const,
    };
    return failureDiagnostic;
  }
  socket.end(payload);
  return null;
}

function sendFailure(
  socket: Socket,
  requestId: string,
  errorCode: "request_invalid" | ScanFailureCode = "executor_failed",
  failureDiagnostic: ReturnType<typeof readScanFailureDiagnostic> = null,
): void {
  socket.end(JSON.stringify({
    protocolVersion: 1,
    requestId,
    errorCode,
    ...(failureDiagnostic ? { failureDiagnostic } : {}),
  }));
}

function getRuntimeFailureCode(error: unknown): ScanFailureCode {
  if (
    error instanceof Error &&
    SCAN_FAILURE_CODES.includes(error.message as ScanFailureCode)
  ) {
    return error.message as ScanFailureCode;
  }
  return "executor_failed";
}

function getRequestId(input: unknown): string | null {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input) ||
    Object.getPrototypeOf(input) !== Object.prototype
  ) {
    return null;
  }
  const requestId = (input as Record<string, unknown>).requestId;
  return typeof requestId === "string" && /^[0-9a-f-]{36}$/iu.test(requestId)
    ? requestId
    : null;
}

function listen(server: Server, socketPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}
