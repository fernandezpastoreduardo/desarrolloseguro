import { createConnection } from "node:net";
import { RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS } from "./runtime-coordinator-timeouts.js";
import { readRuntimeCoordinatorSocketTrust, type RuntimeCoordinatorSocketIdentity } from "./runtime-coordinator-socket-trust.js";
import { PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES } from "./public-audit-v2-browser-run-contract.js";

export type PublicAuditV2BrowserCoordinatorSocketOptions = RuntimeCoordinatorSocketIdentity & {
  timeoutMs?: number;
};

/** Envía una línea JSON al coordinador y devuelve el texto completo de su respuesta (una línea o un fallo). */
export type PublicAuditV2BrowserCoordinatorExchange = (line: string, signal: AbortSignal) => Promise<string>;

/**
 * Transporte worker -> coordinador para la observación V2: una petición por conexión, socket protegido
 * (misma política que V1) y respuesta acotada a 1 MiB. Los errores son códigos cerrados sin contenido.
 */
export function createPublicAuditV2BrowserCoordinatorSocketExchange(
  options: PublicAuditV2BrowserCoordinatorSocketOptions,
): PublicAuditV2BrowserCoordinatorExchange {
  const timeoutMs = options.timeoutMs ?? RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS;
  if (
    options.socketPath.length === 0 ||
    !Number.isSafeInteger(options.expectedSocketUid) ||
    options.expectedSocketUid < 0 ||
    !Number.isSafeInteger(options.expectedSocketGid) ||
    options.expectedSocketGid < 0 ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1
  ) {
    throw new Error("public_audit_v2_browser_coordinator_config_invalid");
  }
  return async (line, signal) => {
    if (signal.aborted) throw new Error("request_aborted");
    const trust = await readRuntimeCoordinatorSocketTrust(options);
    if (trust === "unavailable") throw new Error("coordinator_unavailable");
    if (trust === "untrusted") throw new Error("coordinator_socket_untrusted");
    return exchangeLine(options.socketPath, line, signal, timeoutMs);
  };
}

function exchangeLine(socketPath: string, line: string, signal: AbortSignal, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath);
    const chunks: Buffer[] = [];
    let receivedBytes = 0;
    let settled = false;
    const settle = (error: Error | null, text?: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      socket.destroy();
      if (error) reject(error);
      else resolve(text ?? "");
    };
    const onAbort = (): void => settle(new Error("request_aborted"));
    const timer = setTimeout(() => settle(new Error("coordinator_unavailable")), timeoutMs);
    signal.addEventListener("abort", onAbort, { once: true });
    socket.once("connect", () => socket.write(line));
    socket.on("data", (chunk: Buffer) => {
      receivedBytes += chunk.byteLength;
      if (receivedBytes > PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES) {
        settle(new Error("coordinator_response_too_large"));
        return;
      }
      chunks.push(chunk);
    });
    socket.once("error", () => settle(new Error("coordinator_unavailable")));
    socket.once("end", () => settle(null, Buffer.concat(chunks).toString("utf8")));
  });
}
