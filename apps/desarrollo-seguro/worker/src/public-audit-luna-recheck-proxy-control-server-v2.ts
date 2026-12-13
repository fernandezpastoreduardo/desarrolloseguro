import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import {
  PUBLIC_AUDIT_LUNA_RECHECK_PROXY_REQUEST_LIMIT_V2,
  PUBLIC_AUDIT_LUNA_RECHECK_PROXY_RESPONSE_LIMIT_V2,
  parsePublicAuditLunaRecheckProxyRequestV2,
  parsePublicAuditLunaRecheckProxyResponseV2,
  type PublicAuditLunaRecheckProxyIdentityV2,
  type PublicAuditLunaRecheckProxyRequestV2,
} from "./public-audit-luna-recheck-proxy-protocol-v2.js";

export const PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CONTROL_HOST_V2 = "127.0.0.1" as const;
export const PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CONTROL_PORT_V2 = 43_178;
const MAX_ACTIVE_CONNECTIONS = 1;

export type PublicAuditLunaRecheckProxyControlServerV2 = {
  address: AddressInfo;
  close(): Promise<void>;
};

export type PublicAuditLunaRecheckProxyControlServerOptionsV2 = {
  identity: PublicAuditLunaRecheckProxyIdentityV2;
  execute(request: PublicAuditLunaRecheckProxyRequestV2, signal: AbortSignal): Promise<unknown>;
  port?: number;
};

/** Serves one fixed recheck operation on proxy loopback; never exposes a public API. */
export async function startPublicAuditLunaRecheckProxyControlServerV2(
  options: PublicAuditLunaRecheckProxyControlServerOptionsV2,
): Promise<PublicAuditLunaRecheckProxyControlServerV2> {
  validateOptions(options);
  let activeConnections = 0;
  let closed = false;
  const activeControllers = new Set<AbortController>();
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    if (closed || activeConnections >= MAX_ACTIVE_CONNECTIONS) {
      socket.destroy();
      return;
    }
    activeConnections += 1;
    socket.setNoDelay(true);
    socket.setTimeout(30_000, () => socket.destroy());
    void handleConnection(socket).finally(() => { activeConnections -= 1; });
  });
  await listen(server, options.port ?? PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CONTROL_PORT_V2);
  const address = server.address();
  if (!address || typeof address === "string" || address.address !== PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CONTROL_HOST_V2) {
    await closeServer(server);
    throw new Error("public_audit_luna_recheck_proxy_control_bind_failed");
  }

  return {
    address,
    async close() {
      if (closed) return;
      closed = true;
      for (const controller of activeControllers) controller.abort();
      await closeServer(server);
    },
  };

  async function handleConnection(socket: Socket): Promise<void> {
    const controller = new AbortController();
    activeControllers.add(controller);
    const abortProbe = (): void => controller.abort();
    socket.once("end", abortProbe);
    socket.once("close", abortProbe);
    socket.once("error", abortProbe);
    try {
      const requestInput = await readSingleRequestFrame(socket);
      if (requestInput === null || controller.signal.aborted) { socket.destroy(); return; }
      let request: PublicAuditLunaRecheckProxyRequestV2;
      try {
        request = parsePublicAuditLunaRecheckProxyRequestV2(requestInput);
      } catch {
        socket.destroy();
        return;
      }
      if (!sameIdentity(request, options.identity)) { socket.destroy(); return; }
      let responseInput: unknown;
      try {
        responseInput = await options.execute(request, controller.signal);
      } catch {
        if (controller.signal.aborted) { socket.destroy(); return; }
        responseInput = unavailableResponse(request);
      }
      if (controller.signal.aborted) { socket.destroy(); return; }
      const response = parsePublicAuditLunaRecheckProxyResponseV2(responseInput, request);
      await writeAndClose(socket, response);
    } catch {
      socket.destroy();
    } finally {
      activeControllers.delete(controller);
    }
  }
}

function unavailableResponse(request: PublicAuditLunaRecheckProxyRequestV2) {
  return {
    protocolVersion: 2,
    kind: "recheck_result",
    analysisId: request.analysisId,
    runId: request.runId,
    requestId: request.requestId,
    controlId: request.controlId,
    hostname: request.hostname,
    phase: request.phase,
    status: "unavailable",
    evidence: {},
    requestsCount: 0,
    bytesCount: 0,
    causeCode: "broker_failed",
  };
}

function validateOptions(options: PublicAuditLunaRecheckProxyControlServerOptionsV2): void {
  if (!options || typeof options.execute !== "function" ||
      (options.port !== undefined && (!Number.isSafeInteger(options.port) || options.port < 0 || options.port > 65_535))) {
    throw new Error("public_audit_luna_recheck_proxy_control_configuration_invalid");
  }
  try {
    parsePublicAuditLunaRecheckProxyRequestV2({
      ...options.identity, protocolVersion: 2, kind: "recheck", controlId: "DS-DNS-01",
      hostname: "example.org", phase: "before_consent",
    });
  } catch {
    throw new Error("public_audit_luna_recheck_proxy_control_configuration_invalid");
  }
}

function sameIdentity(request: PublicAuditLunaRecheckProxyRequestV2, identity: PublicAuditLunaRecheckProxyIdentityV2): boolean {
  return request.analysisId === identity.analysisId && request.runId === identity.runId && request.requestId === identity.requestId;
}

function readSingleRequestFrame(socket: Socket): Promise<unknown | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;
    let expectedBytes: number | null = null;
    const finish = (value: unknown | null): void => {
      if (settled) return;
      settled = true;
      socket.removeListener("data", onData);
      socket.removeListener("end", onEnd);
      socket.removeListener("error", onFailure);
      socket.removeListener("close", onFailure);
      resolve(value);
    };
    const onData = (chunk: Buffer): void => {
      totalBytes += chunk.byteLength;
      if (totalBytes > PUBLIC_AUDIT_LUNA_RECHECK_PROXY_REQUEST_LIMIT_V2 + 4) {
        socket.destroy();
        finish(null);
        return;
      }
      chunks.push(Buffer.from(chunk));
      const bytes = Buffer.concat(chunks, totalBytes);
      if (expectedBytes === null && bytes.length >= 4) {
        expectedBytes = bytes.readUInt32BE(0);
        if (expectedBytes < 2 || expectedBytes > PUBLIC_AUDIT_LUNA_RECHECK_PROXY_REQUEST_LIMIT_V2) {
          socket.destroy();
          finish(null);
          return;
        }
      }
      if (expectedBytes === null || bytes.length < expectedBytes + 4) return;
      if (bytes.length !== expectedBytes + 4) {
        socket.destroy();
        finish(null);
        return;
      }
      let decoded: unknown;
      try {
        decoded = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(4))) as unknown;
      } catch {
        socket.destroy();
        finish(null);
        return;
      }
      socket.removeListener("data", onData);
      socket.on("data", () => socket.destroy());
      finish(decoded);
    };
    const onEnd = (): void => { if (!settled) finish(null); };
    const onFailure = (): void => finish(null);
    socket.on("data", onData);
    socket.once("end", onEnd);
    socket.once("error", onFailure);
    socket.once("close", onFailure);
  });
}

function writeAndClose(socket: Socket, response: unknown): Promise<void> {
  let payload: Buffer;
  try { payload = Buffer.from(JSON.stringify(response), "utf8"); }
  catch { return Promise.reject(new Error("public_audit_luna_recheck_proxy_control_response_invalid")); }
  if (payload.byteLength < 2 || payload.byteLength > PUBLIC_AUDIT_LUNA_RECHECK_PROXY_RESPONSE_LIMIT_V2) {
    return Promise.reject(new Error("public_audit_luna_recheck_proxy_control_response_invalid"));
  }
  const frame = Buffer.allocUnsafe(4 + payload.byteLength);
  frame.writeUInt32BE(payload.byteLength, 0);
  payload.copy(frame, 4);
  return new Promise((resolve, reject) => {
    if (socket.destroyed) return reject(new Error("public_audit_luna_recheck_proxy_control_socket_closed"));
    socket.end(frame, (error?: Error | null) => error ? reject(error) : resolve());
  });
}

function listen(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error): void => { server.removeListener("listening", onListening); reject(error); };
    const onListening = (): void => { server.removeListener("error", onError); resolve(); };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen({ host: PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CONTROL_HOST_V2, port, exclusive: true });
  });
}

function closeServer(server: Server): Promise<void> {
  if (!server.listening) return Promise.resolve();
  return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
