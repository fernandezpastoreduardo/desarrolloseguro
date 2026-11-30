import { randomUUID } from "node:crypto";
import { lstat, stat } from "node:fs/promises";
import { createConnection } from "node:net";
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

/** Owns the private Unix-socket protocol and returns only parsed transport data. */
export class ProcessorAuditorTransport {
  constructor(private readonly options: ProcessorAuditorTransportOptions) {}

  async request(
    operation: ProcessorAuditorOperation,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<unknown | null> {
    if (operation === "read_internal_audit_public_summary") {
      if (timeoutMs !== PROCESSOR_AUDITOR_INTERNAL_AUDIT_TIMEOUT_MS) return null;
    } else if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > PROCESSOR_AUDITOR_MAX_STANDARD_TIMEOUT_MS) {
      return null;
    }
    if (signal?.aborted) return null;
    try { await this.assertReady(); } catch { return null; }
    const requestId = randomUUID();
    const request = `${JSON.stringify({ protocolVersion: 1, requestId, operation })}\n`;
    if (Buffer.byteLength(request) > MAX_REQUEST_BYTES) return null;
    return new Promise((resolve) => {
      const socket = createConnection(this.options.socketPath);
      let settled = false;
      let received = 0;
      const chunks: Buffer[] = [];
      const timer = setTimeout(() => finish(null), timeoutMs);
      const onAbort = () => finish(null);
      const finish = (value: unknown | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        socket.destroy();
        resolve(value);
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      socket.once("connect", () => socket.write(request));
      socket.on("data", (chunk) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        received += buffer.byteLength;
        if (received > MAX_RESPONSE_BYTES) { finish(null); return; }
        chunks.push(buffer);
      });
      socket.once("error", () => finish(null));
      socket.once("end", () => {
        if (settled) return;
        const bytes = Buffer.concat(chunks);
        const newline = bytes.indexOf(0x0a);
        if (newline !== bytes.byteLength - 1 || newline < 1) { finish(null); return; }
        try {
          const value: unknown = JSON.parse(bytes.subarray(0, newline).toString("utf8"));
          if (!isRecord(value) || value.requestId !== requestId) { finish(null); return; }
          finish(value);
        } catch { finish(null); }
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
