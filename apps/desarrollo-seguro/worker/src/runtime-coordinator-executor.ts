import { randomUUID } from "node:crypto";
import { lstat, stat } from "node:fs/promises";
import { createConnection } from "node:net";
import { dirname } from "node:path";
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
import { RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS } from "./runtime-coordinator-timeouts.js";
import { parsePublicAuditProgressEvent, parseScanFailureDiagnostic, type PublicAuditProgressEvent, type ScanFailureDiagnostic } from "@desarrolloseguro/core";
import { attachScanFailureDiagnostic } from "./runtime-diagnostics.js";

export type RuntimeCoordinatorExecutorOptions = {
  socketPath: string;
  expectedSocketUid: number;
  expectedSocketGid: number;
  timeoutMs?: number;
};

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

  constructor(private readonly options: RuntimeCoordinatorExecutorOptions) {
    this.timeoutMs = options.timeoutMs ?? RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS;
    if (
      options.socketPath.length === 0 ||
      !Number.isSafeInteger(options.expectedSocketUid) ||
      options.expectedSocketUid < 0 ||
      !Number.isSafeInteger(options.expectedSocketGid) ||
      options.expectedSocketGid < 0 ||
      !Number.isSafeInteger(this.timeoutMs) ||
      this.timeoutMs < 1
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
        ...(job.profileVersion === "domain-v5" && job.targetUrl !== null ? { targetUrl: job.targetUrl } : {}),
      });
    } catch {
      throw new Error("executor_request_invalid");
    }
    const serializedRequest = `${JSON.stringify(request)}\n`;
    if (Buffer.byteLength(serializedRequest) > MAX_EXECUTOR_REQUEST_BYTES) {
      throw new Error("executor_request_invalid");
    }

    await this.assertReady();
    return this.exchange(request, serializedRequest, signal, onProgress, captureReady?.onCaptureReady);
  }

  async assertReady(): Promise<void> {
    let socket;
    let directory;
    try {
      socket = await lstat(this.options.socketPath);
      directory = await stat(dirname(this.options.socketPath));
    } catch {
      throw failure("coordinator_unavailable", "executor", "runtime_coordinator_unavailable");
    }
    if (
      !socket.isSocket() ||
      socket.uid !== this.options.expectedSocketUid ||
      socket.gid !== this.options.expectedSocketGid ||
      (socket.mode & 0o007) !== 0 ||
      !directory.isDirectory() ||
      directory.uid !== this.options.expectedSocketUid ||
      directory.gid !== this.options.expectedSocketGid ||
      (directory.mode & 0o027) !== 0
    ) {
      throw failure("coordinator_socket_untrusted", "executor", "runtime_coordinator_socket_untrusted");
    }
  }

  private exchange(
    request: TransportV1ExecutorRequest,
    serializedRequest: string,
    signal: AbortSignal,
    onProgress?: (event: PublicAuditProgressEvent) => Promise<void>,
    onCaptureReady?: (event: PublicAuditCaptureReadyEventV1) => Promise<void>,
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
        const error = new Error(code);
        if (failureDiagnostic !== undefined) {
          attachScanFailureDiagnostic(error, {
            type: "runtime_diagnostic",
            ...failureDiagnostic,
          });
        }
        reject(error);
      };

      const consumePayload = async (payload: unknown): Promise<void> => {
        if (hasPublicAuditCaptureReadyField(payload)) {
          const ready = parsePublicAuditCaptureReadyMessage(payload, request.requestId, request.publicAuditAnalysisId);
          if (!onCaptureReady || !ready || captureReadyReceived) {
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
          const event = parsePublicAuditProgressEvent(payload.progressEvent);
          if (!event) throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
          try {
            await onProgress?.(event);
          } catch {
            throw failure("executor_failed", "scan_runtime_executor", "executor_application_failed");
          }
          return;
        }

        if (responsePayload !== undefined || onCaptureReady && !captureReadyReceived) {
          throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
        }
        responsePayload = payload;
      };

      signal.addEventListener("abort", onAbort, { once: true });
      socket.once("connect", () => socket.write(serializedRequest));
      socket.on("data", (chunk: Buffer) => {
        receivedBytes += chunk.byteLength;
        if (receivedBytes > MAX_EXECUTOR_RESPONSE_BYTES) {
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
              throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
            }
            await consumePayload(payload);
          }).catch((error: unknown) => {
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
      socket.once("error", () => finishWithError(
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
              throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
            }
            await consumePayload(payload);
          }
          if (responsePayload === undefined) throw failure("executor_response_invalid", "response_validation", "executor_response_invalid");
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
