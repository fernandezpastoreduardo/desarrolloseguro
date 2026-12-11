import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import {
  PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_REQUEST_BYTES_V1,
  PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_RESPONSE_BYTES_V1,
  parsePublicAuditCaptureProxyDnsControlRequestLineV1,
  parsePublicAuditCaptureProxyDnsControlResponseLineV1,
  type PublicAuditCaptureProxyDnsControlRequestV1,
  type PublicAuditCaptureProxyDnsControlResponseV1,
  type PublicAuditCaptureProxyDnsControlStateV1,
  type PublicAuditCaptureProxyDnsFactsResponseV1,
  type PublicAuditCaptureProxyDnsSetContextRequestV1,
} from "./public-audit-capture-proxy-dns-control-protocol-v1.js";

export const PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_HOST_V1 = "127.0.0.1" as const;
export const PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_PORT_V1 = 43177;
const MAX_ACTIVE_CONNECTIONS_V1 = 16;

export type PublicAuditCaptureProxyDnsControlServerOptionsV1 = {
  /** Test-only port seam. Production callers omit this and always bind the fixed port. */
  port?: number;
  setContext(request: PublicAuditCaptureProxyDnsSetContextRequestV1): void | Promise<void>;
  readFacts(request: Extract<PublicAuditCaptureProxyDnsControlRequestV1, { kind: "read_dns_facts" }>):
    PublicAuditCaptureProxyDnsFactsResponseV1 | unknown | Promise<PublicAuditCaptureProxyDnsFactsResponseV1 | unknown>;
};

export type PublicAuditCaptureProxyDnsControlServerV1 = {
  address: AddressInfo;
  close(): Promise<void>;
};

/** Serves the private one-line DNS control protocol on loopback only. */
export async function startPublicAuditCaptureProxyDnsControlServerV1(
  options: PublicAuditCaptureProxyDnsControlServerOptionsV1,
): Promise<PublicAuditCaptureProxyDnsControlServerV1> {
  if (!options || typeof options.setContext !== "function" || typeof options.readFacts !== "function" ||
      (options.port !== undefined && (!Number.isSafeInteger(options.port) || options.port < 0 || options.port > 65_535))) {
    throw new Error("public_audit_capture_proxy_dns_control_server_configuration_invalid");
  }

  let state: PublicAuditCaptureProxyDnsControlStateV1 | undefined;
  let activeConnections = 0;
  let operationQueue: Promise<void> = Promise.resolve();
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    activeConnections += 1;
    if (activeConnections > MAX_ACTIVE_CONNECTIONS_V1) {
      socket.destroy();
      activeConnections -= 1;
      return;
    }
    socket.setNoDelay(true);
    void handleConnection(socket).finally(() => { activeConnections -= 1; });
  });
  await listenLoopback(server, options.port ?? PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_PORT_V1);
  const boundAddress = server.address();
  if (!boundAddress || typeof boundAddress === "string" || boundAddress.address !== PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_HOST_V1) {
    await closeServer(server);
    throw new Error("public_audit_capture_proxy_dns_control_server_bind_failed");
  }

  return {
    address: boundAddress,
    close: () => closeServer(server),
  };

  async function handleConnection(socket: Socket): Promise<void> {
    const requestLine = await readSingleRequestLine(socket);
    if (requestLine === null) return;
    let response: PublicAuditCaptureProxyDnsControlResponseV1;
    const operation = operationQueue.then(async () => {
      const parsed = parsePublicAuditCaptureProxyDnsControlRequestLineV1(requestLine, state);
      if (parsed.request.kind === "set_context") {
        await options.setContext(parsed.request);
        const nextResponse = contextSetResponse(parsed.request);
        const responseLine = serializeResponse(nextResponse);
        parsePublicAuditCaptureProxyDnsControlResponseLineV1(responseLine, parsed.request, parsed.state);
        state = parsed.state;
        response = nextResponse;
        return;
      }

      // Consume the one-time read before awaiting its callback so failures cannot be replayed.
      state = parsed.state;
      const nextResponse = await options.readFacts(parsed.request);
      const responseLine = serializeResponse(nextResponse);
      response = parsePublicAuditCaptureProxyDnsControlResponseLineV1(responseLine, parsed.request, parsed.state);
    });
    operationQueue = operation.catch(() => undefined);
    try {
      await operation;
      const responseLine = serializeResponse(response!);
      await writeAndClose(socket, responseLine);
    } catch {
      socket.destroy();
    }
  }
}

function contextSetResponse(request: PublicAuditCaptureProxyDnsSetContextRequestV1): PublicAuditCaptureProxyDnsControlResponseV1 {
  return {
    protocolVersion: 1,
    kind: "context_set",
    analysisId: request.analysisId,
    runId: request.runId,
    requestId: request.requestId,
    branch: request.branch,
    phase: request.phase,
    checkpoint: request.checkpoint,
    contextSequence: request.contextSequence,
    status: "accepted",
  };
}

function serializeResponse(response: unknown): string {
  let line: string;
  try {
    line = `${JSON.stringify(response)}\n`;
  } catch {
    throw new Error("public_audit_capture_proxy_dns_control_response_invalid");
  }
  if (Buffer.byteLength(line, "utf8") > PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_RESPONSE_BYTES_V1) {
    throw new Error("public_audit_capture_proxy_dns_control_response_invalid");
  }
  return line;
}

function readSingleRequestLine(socket: Socket): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;
    const finish = (line: string | null): void => {
      if (settled) return;
      settled = true;
      socket.removeListener("data", onData);
      socket.removeListener("end", onEnd);
      socket.removeListener("error", onError);
      socket.removeListener("close", onClose);
      resolve(line);
    };
    const onData = (chunk: Buffer): void => {
      totalBytes += chunk.byteLength;
      if (totalBytes > PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_REQUEST_BYTES_V1) {
        socket.destroy();
        finish(null);
        return;
      }
      chunks.push(Buffer.from(chunk));
    };
    const onEnd = (): void => {
      if (totalBytes < 2) return finish(null);
      try {
        finish(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
      } catch {
        finish(null);
      }
    };
    const onError = (): void => finish(null);
    const onClose = (): void => finish(null);
    socket.on("data", onData);
    socket.once("end", onEnd);
    socket.once("error", onError);
    socket.once("close", onClose);
  });
}

function writeAndClose(socket: Socket, line: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (socket.destroyed) return reject(new Error("public_audit_capture_proxy_dns_control_socket_closed"));
    socket.end(line, "utf8", (error?: Error | null) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function listenLoopback(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error): void => {
      server.removeListener("listening", onListening);
      reject(error);
    };
    const onListening = (): void => {
      server.removeListener("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen({ host: PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_HOST_V1, port, exclusive: true });
  });
}

function closeServer(server: Server): Promise<void> {
  if (!server.listening) return Promise.resolve();
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}
