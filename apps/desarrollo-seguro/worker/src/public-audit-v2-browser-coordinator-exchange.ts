import { createConnection } from "node:net";
import { StringDecoder } from "node:string_decoder";
import { RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS } from "./runtime-coordinator-timeouts.js";
import { readRuntimeCoordinatorSocketTrust, type RuntimeCoordinatorSocketIdentity } from "./runtime-coordinator-socket-trust.js";
import { PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES } from "./public-audit-v2-browser-run-contract.js";
import { isPublicAuditV2BrowserProgressLine } from "./public-audit-v2-browser-progress-line.js";

export type PublicAuditV2BrowserCoordinatorSocketOptions = RuntimeCoordinatorSocketIdentity & {
  timeoutMs?: number;
};

/**
 * Envía una línea JSON al coordinador y devuelve el texto de su respuesta final (una línea o un fallo). Las líneas de
 * progreso (E-2) se entregan a `onProgressLine` en cuanto llegan y no forman parte de ese texto.
 */
export type PublicAuditV2BrowserCoordinatorExchange = (
  line: string,
  signal: AbortSignal,
  onProgressLine?: (line: string) => void,
) => Promise<string>;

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
  return async (line, signal, onProgressLine) => {
    if (signal.aborted) throw new Error("request_aborted");
    const trust = await readRuntimeCoordinatorSocketTrust(options);
    if (trust === "unavailable") throw new Error("coordinator_unavailable");
    if (trust === "untrusted") throw new Error("coordinator_socket_untrusted");
    return exchangeLine(options.socketPath, line, signal, timeoutMs, onProgressLine);
  };
}

function exchangeLine(
  socketPath: string,
  line: string,
  signal: AbortSignal,
  timeoutMs: number,
  onProgressLine?: (line: string) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath);
    const finalLines: string[] = [];
    let progressLines = 0;
    const decoder = new StringDecoder("utf8");
    let pending = "";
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
    /** Las líneas de progreso van al destino en cuanto llegan; el resto forma la respuesta final. Un fallo del destino cierra la petición. */
    const routeLine = (text: string): void => {
      if (onProgressLine !== undefined && isPublicAuditV2BrowserProgressLine(text)) {
        progressLines += 1;
        try {
          onProgressLine(text);
        } catch (error) {
          settle(error instanceof Error ? error : new Error("coordinator_response_invalid"));
        }
        return;
      }
      finalLines.push(`${text}\n`);
    };
    socket.once("connect", () => socket.write(line));
    socket.on("data", (chunk: Buffer) => {
      receivedBytes += chunk.byteLength;
      if (receivedBytes > PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES) {
        settle(new Error("coordinator_response_too_large"));
        return;
      }
      pending += decoder.write(chunk);
      let newline = pending.indexOf("\n");
      while (newline >= 0 && !settled) {
        routeLine(pending.slice(0, newline));
        pending = pending.slice(newline + 1);
        newline = pending.indexOf("\n");
      }
    });
    socket.once("error", () => settle(new Error("coordinator_unavailable")));
    socket.once("end", () => {
      pending += decoder.end();
      if (pending.length > 0 && !settled) routeLine(pending);
      // Solo progreso y ninguna respuesta final: código cerrado propio, no un texto vacío que parezca JSON inválido.
      if (!settled && finalLines.length === 0 && progressLines > 0) {
        settle(new Error("coordinator_response_progress_only"));
        return;
      }
      settle(null, finalLines.join(""));
    });
  });
}
