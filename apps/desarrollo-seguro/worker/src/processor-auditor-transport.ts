import { randomUUID } from "node:crypto";
import { lstat, stat } from "node:fs/promises";
import { createConnection, type Socket } from "node:net";
import { dirname } from "node:path";

const MAX_REQUEST_BYTES = 1_024;
const MAX_RESPONSE_BYTES = 70 * 1_024;
export const PROCESSOR_AUDITOR_MAX_STANDARD_TIMEOUT_MS = 30_000;
export const PROCESSOR_AUDITOR_INTERNAL_AUDIT_TIMEOUT_MS = 120_000;

export type ProcessorAuditorOperation =
  | "read_processor_transparency"
  | "read_internal_audit_public_summary";

export type ProcessorAuditorTransportOptions = {
  socketPath: string;
  expectedSocketUid: number;
  expectedSocketGid: number;
};

export type ProcessorAuditorTransportFailureCode =
  | "socket_unavailable"
  | "timeout"
  | "cancelled"
  | "response_invalid"
  | "request_configuration_invalid";

export type ProcessorAuditorTransportResult =
  | { kind: "response"; requestId: string; value: unknown }
  | { kind: "failure"; requestId: string; code: ProcessorAuditorTransportFailureCode };

/** Owns the private Unix-socket protocol and returns only parsed transport data. */
export class ProcessorAuditorTransport {
  constructor(private readonly options: ProcessorAuditorTransportOptions) {}

  async request(
    operation: ProcessorAuditorOperation,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<unknown | null> {
    const result = await this.requestWithDiagnostics(operation, timeoutMs, signal);
    return result.kind === "response" ? result.value : null;
  }

  async requestWithDiagnostics(
    operation: ProcessorAuditorOperation,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<ProcessorAuditorTransportResult> {
    const requestId = randomUUID();
    if (operation === "read_internal_audit_public_summary") {
      if (timeoutMs !== PROCESSOR_AUDITOR_INTERNAL_AUDIT_TIMEOUT_MS) {
        return { kind: "failure", requestId, code: "request_configuration_invalid" };
      }
    } else if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > PROCESSOR_AUDITOR_MAX_STANDARD_TIMEOUT_MS) {
      return { kind: "failure", requestId, code: "request_configuration_invalid" };
    }
    if (signal?.aborted) return { kind: "failure", requestId, code: "cancelled" };
    try { await this.assertReady(); } catch { return { kind: "failure", requestId, code: "socket_unavailable" }; }
    const protocolVersion = operation === "read_internal_audit_public_summary" ? 2 : 1;
    const request = `${JSON.stringify({ protocolVersion, requestId, operation })}\n`;
    if (Buffer.byteLength(request) > MAX_REQUEST_BYTES) {
      return { kind: "failure", requestId, code: "request_configuration_invalid" };
    }
    return new Promise((resolve) => {
      let settled = false;
      let received = 0;
      const chunks: Buffer[] = [];
      let socket: Socket | undefined;
      const timer = setTimeout(() => finish({ kind: "failure", requestId, code: "timeout" }), timeoutMs);
      const onAbort = () => finish({ kind: "failure", requestId, code: "cancelled" });
      const finish = (result: ProcessorAuditorTransportResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        socket?.destroy();
        resolve(result);
      };
      try { socket = createConnection(this.options.socketPath); } catch {
        finish({ kind: "failure", requestId, code: "socket_unavailable" });
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });
      socket.once("connect", () => socket?.write(request));
      socket.on("data", (chunk) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        received += buffer.byteLength;
        if (received > MAX_RESPONSE_BYTES) {
          finish({ kind: "failure", requestId, code: "response_invalid" });
          return;
        }
        chunks.push(buffer);
      });
      socket.once("error", () => finish({ kind: "failure", requestId, code: "socket_unavailable" }));
      socket.once("end", () => {
        if (settled) return;
        const bytes = Buffer.concat(chunks);
        const newline = bytes.indexOf(0x0a);
        if (newline !== bytes.byteLength - 1 || newline < 1) {
          finish({ kind: "failure", requestId, code: "response_invalid" });
          return;
        }
        try {
          const value: unknown = JSON.parse(bytes.subarray(0, newline).toString("utf8"));
          if (!isRecord(value) || value.requestId !== requestId) {
            finish({ kind: "failure", requestId, code: "response_invalid" });
            return;
          }
          finish({ kind: "response", requestId, value });
        } catch {
          finish({ kind: "failure", requestId, code: "response_invalid" });
        }
      });
      if (signal?.aborted) onAbort();
    });
  }

  private async assertReady(): Promise<void> {
    const [socket, directory] = await Promise.all([
      lstat(this.options.socketPath),
      stat(dirname(this.options.socketPath)),
    ]);
    if (!socket.isSocket() || socket.uid !== this.options.expectedSocketUid || socket.gid !== this.options.expectedSocketGid ||
        (socket.mode & 0o007) !== 0 || !directory.isDirectory() ||
        directory.uid !== this.options.expectedSocketUid || directory.gid !== this.options.expectedSocketGid ||
        (directory.mode & 0o027) !== 0) throw new Error("processor_auditor_socket_untrusted");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
