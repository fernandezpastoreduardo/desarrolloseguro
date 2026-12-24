import { parseTransportV1HstsPolicyWire } from "./transport-v1-hsts-policy-wire.js";
const PROBE_RESULT_WIRE_KEYS = new Set([
  "evidence", "requestsCount", "bytesCount", "errorCode", "hstsPolicy", "certificateForensics", "certificateForensicsRejection",
]);
import { randomUUID } from "node:crypto";
import { chmod, stat } from "node:fs/promises";
import { createConnection, createServer, type Server, type Socket } from "node:net";
import { dirname } from "node:path";
import {
  isTlsCertificateForensicsWireRejectionV1,
  normalizeHostname,
  readTlsCertificateForensicsWireV1,
  type TlsCertificateForensicsInputV1,
  type TlsCertificateForensicsWireRejectionV1,
} from "@desarrolloseguro/core";
import {
  createTransportV1EgressBroker,
  type TransportV1BrokerRequest,
  type TransportV1BrokerResponse,
  type TransportV1ProbeOperation,
} from "./transport-v1-egress-broker.js";
import type {
  TransportV1ObservationSource,
  TransportV1ProbeResult,
} from "./transport-v1-executor.js";
import { getTransportBudget } from "./transport-budget.js";
import {
  MAX_TRANSPORT_EVIDENCE_FIELDS,
  MAX_TRANSPORT_IPC_RESPONSE_BYTES,
  MAX_TRANSPORT_PUBLIC_POLICY_DECLARATIONS_CHARS,
  MAX_TRANSPORT_PUBLIC_POLICY_DOCUMENTS_CHARS,
} from "./transport-v1-evidence-contract.js";
import type { ScanProfileVersion } from "./scan-profile-contract.js";

const MAX_IPC_REQUEST_BYTES = 4 * 1024;
const MAX_IPC_RESPONSE_BYTES = MAX_TRANSPORT_IPC_RESPONSE_BYTES;
// Allow one short-lived connection per bounded probe. Completed client sockets
// can remain open briefly while their close events propagate; the broker still
// limits active network observations to two at a time.
const MAX_IPC_CONNECTIONS = 5;
const IPC_TIMEOUT_MS = 15_000;
const FORBIDDEN_EVIDENCE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const SAFE_PROBE_ERROR_CODES = new Set([
  "dns_resolution_failed", "connection_failed", "broker_failed",
  "request_aborted", "request_timeout", "response_size_limit_exceeded",
  "https_request_failed", "http_request_failed", "invalid_http_response",
  "redirect_limit_exceeded", "redirect_origin_not_allowlisted",
  "redirect_path_not_allowlisted", "tls_certificate_invalid",
  "tls_handshake_failed", "transport_failed",
]);
/** Starts a per-job broker on a Unix domain socket with restrictive permissions. */
export async function listenTransportV1EgressBroker(
  socketPath: string,
  jobHostnameInput: unknown,
  source: TransportV1ObservationSource,
  profileVersion: ScanProfileVersion = "transport-v1",
  targetPath = "/",
): Promise<{ close: () => Promise<void> }> {
  if (process.platform === "win32" || socketPath.length === 0) {
    throw new Error("egress_broker_socket_invalid");
  }
  await assertPrivateSocketDirectory(socketPath);
  const jobHostname = normalizeHostname(jobHostnameInput);
  const broker = createTransportV1EgressBroker(jobHostname, source, profileVersion, targetPath);
  const timeoutMs = profileVersion === "domain-v4" || profileVersion === "domain-v5"
    ? getTransportBudget(profileVersion).maxDurationMs
    : IPC_TIMEOUT_MS;
  let activeConnections = 0;
  const server = createServer((socket) => {
    if (activeConnections >= MAX_IPC_CONNECTIONS) {
      socket.destroy();
      return;
    }
    activeConnections += 1;
    handleConnection(socket, broker, () => {
      activeConnections -= 1;
    }, timeoutMs);
  });
  await listen(server, socketPath);
  try {
    await chmod(socketPath, 0o660);
  } catch (error) {
    await closeServer(server);
    throw error;
  }
  return { close: () => closeServer(server) };
}

/** Adapts the fixed probe API to request/response calls over a Unix socket. */
export function createUnixSocketObservationSource(
  socketPath: string,
  profileVersion: ScanProfileVersion = "transport-v1",
  targetPath = "/",
): TransportV1ObservationSource {
  if (process.platform === "win32" || socketPath.length === 0) {
    throw new Error("egress_broker_socket_invalid");
  }
  return {
    sourceKind: "network",
    observeDns: (hostname, signal, requestedPath = targetPath) => requestOperation(socketPath, hostname, "dns", signal, profileVersion, requestedPath),
    observeTls: (hostname, signal, requestedPath = targetPath) => requestOperation(socketPath, hostname, "tls", signal, profileVersion, requestedPath),
    observeHttp: (hostname, method, signal, requestedPath = targetPath) =>
      requestOperation(socketPath, hostname, method === "HEAD" ? "http-head" : "http-get", signal, profileVersion, requestedPath),
    observeHeaders: (hostname, signal, requestedPath = targetPath) => requestOperation(socketPath, hostname, "headers", signal, profileVersion, requestedPath),
  };
}

function handleConnection(
  socket: Socket,
  broker: (request: unknown, signal: AbortSignal) => Promise<TransportV1BrokerResponse>,
  onClose: () => void,
  timeoutMs: number,
): void {
  let receivedBytes = 0;
  const chunks: Buffer[] = [];
  const controller = new AbortController();
  const timeout = setTimeout(() => socket.destroy(), timeoutMs);
  socket.once("close", () => {
    clearTimeout(timeout);
    controller.abort();
    onClose();
  });
  socket.on("data", (chunk: Buffer) => {
    receivedBytes += chunk.byteLength;
    if (receivedBytes > MAX_IPC_REQUEST_BYTES) {
      socket.destroy();
      return;
    }
    const newline = chunk.indexOf(0x0a);
    if (newline >= 0) {
      chunks.push(chunk.subarray(0, newline));
      void dispatchRequest(socket, Buffer.concat(chunks), broker, controller.signal, timeout);
      socket.removeAllListeners("data");
      return;
    }
    chunks.push(chunk);
  });
}

async function assertPrivateSocketDirectory(socketPath: string): Promise<void> {
  let directory: Awaited<ReturnType<typeof stat>>;
  try {
    directory = await stat(dirname(socketPath));
  } catch {
    throw new Error("egress_broker_socket_directory_invalid");
  }
  if (
    !directory.isDirectory() ||
    directory.uid !== process.getuid?.() ||
    (directory.mode & 0o077) !== 0
  ) {
    throw new Error("egress_broker_socket_directory_invalid");
  }
}

async function dispatchRequest(
  socket: Socket,
  bytes: Buffer,
  broker: (request: unknown, signal: AbortSignal) => Promise<TransportV1BrokerResponse>,
  signal: AbortSignal,
  timeout: ReturnType<typeof setTimeout>,
): Promise<void> {
  let requestId = "";
  try {
    const request: unknown = JSON.parse(bytes.toString("utf8"));
    if (isRecord(request) && typeof request.requestId === "string") {
      requestId = request.requestId;
    }
    const response = await broker(request, signal);
    const payload = Buffer.from(`${JSON.stringify(response)}\n`, "utf8");
    if (payload.byteLength > MAX_IPC_RESPONSE_BYTES) {
      const boundedResponse: TransportV1BrokerResponse = {
        ...response,
        result: {
          ...response.result,
          evidence: {},
          errorCode: "response_size_limit_exceeded",
        },
      };
      socket.end(`${JSON.stringify(boundedResponse)}\n`);
      return;
    }
    socket.end(payload);
  } catch {
    socket.end(`${JSON.stringify({ protocolVersion: 1, requestId, errorCode: "request_invalid" })}\n`);
  } finally {
    clearTimeout(timeout);
  }
}

async function requestOperation(
  socketPath: string,
  hostnameInput: string,
  operation: TransportV1ProbeOperation,
  signal: AbortSignal,
  profileVersion: ScanProfileVersion,
  targetPath = "/",
): Promise<TransportV1ProbeResult> {
  const budget = getTransportBudget(profileVersion);
  const hostname = normalizeHostname(hostnameInput);
  const request: TransportV1BrokerRequest = {
    protocolVersion: 1,
    requestId: randomUUID(),
    hostname,
    operation,
    targetPath,
  };
  const response = await exchange(
    socketPath,
    request,
    signal,
    profileVersion === "domain-v4" || profileVersion === "domain-v5"
      ? getTransportBudget(profileVersion).maxDurationMs
      : IPC_TIMEOUT_MS,
  );
  if (
    isRecord(response) &&
    Reflect.ownKeys(response).length === 3 &&
    response.protocolVersion === 1 &&
    response.requestId === request.requestId &&
    response.errorCode === "request_invalid"
  ) {
    throw new Error("egress_broker_request_invalid");
  }
  if (
    !isRecord(response) ||
    Reflect.ownKeys(response).length !== 3 ||
    response.protocolVersion !== 1 ||
    response.requestId !== request.requestId ||
    !isRecord(response.result) ||
    Reflect.ownKeys(response.result).some((key) => typeof key !== "string" || !PROBE_RESULT_WIRE_KEYS.has(key)) ||
    !isRecord(response.result.evidence) ||
    !Number.isSafeInteger(response.result.requestsCount) ||
    (response.result.requestsCount as number) < 0 ||
    (response.result.requestsCount as number) > budget.maxRequests ||
    !Number.isSafeInteger(response.result.bytesCount) ||
    (response.result.bytesCount as number) < 0 ||
    (response.result.bytesCount as number) > budget.maxBytes ||
    (Object.hasOwn(response.result, "errorCode") &&
      (typeof response.result.errorCode !== "string" ||
        !SAFE_PROBE_ERROR_CODES.has(response.result.errorCode))) ||
    Object.keys(response.result.evidence).length > MAX_TRANSPORT_EVIDENCE_FIELDS ||
    Object.entries(response.result.evidence).some(
      ([key, value]) =>
        key.length > 64 ||
        FORBIDDEN_EVIDENCE_KEYS.has(key) ||
        (typeof value !== "boolean" && typeof value !== "string" && typeof value !== "number") ||
        (typeof value === "string" &&
          value.length > (key === "publicPolicyDeclaredServices" ? MAX_TRANSPORT_PUBLIC_POLICY_DECLARATIONS_CHARS
            : key === "publicPolicyDiscoveredDocuments" ? MAX_TRANSPORT_PUBLIC_POLICY_DOCUMENTS_CHARS
              : 256)) ||
        (typeof value === "number" && !Number.isFinite(value)),
    )
  ) {
    throw new Error("egress_broker_response_invalid");
  }
  // Misma regla que el broker: la política HSTS solo viene de la cabecera y con forma estricta.
  const hstsPolicy = Object.hasOwn(response.result, "hstsPolicy")
    ? request.operation === "headers" ? parseTransportV1HstsPolicyWire(response.result.hstsPolicy) : null
    : undefined;
  if (Object.hasOwn(response.result, "hstsPolicy") && hstsPolicy === null) throw new Error("egress_broker_response_invalid");
  return {
    evidence: response.result.evidence as TransportV1ProbeResult["evidence"],
    requestsCount: response.result.requestsCount as number,
    bytesCount: response.result.bytesCount as number,
    ...(typeof response.result.errorCode === "string"
      ? { errorCode: response.result.errorCode as TransportV1ProbeResult["errorCode"] }
      : {}),
    ...(hstsPolicy ? { hstsPolicy } : {}),
    ...readCertificateForensicsFromWire(response.result, request.operation),
  };
}

// Mismo criterio que el broker: el registro TLS-E solo desde la sonda tls. Un motivo de descarte llega como código
// cerrado; cualquier otro valor en ese campo es una respuesta mal formada y no se cuenta como descarte válido.
function readCertificateForensicsFromWire(
  result: Record<string, unknown>,
  operation: TransportV1ProbeOperation,
): { certificateForensics?: TlsCertificateForensicsInputV1; certificateForensicsRejection?: TlsCertificateForensicsWireRejectionV1 } {
  if (operation !== "tls") return {};
  if (Object.hasOwn(result, "certificateForensics")) {
    const read = readTlsCertificateForensicsWireV1(result.certificateForensics);
    return read.status === "accepted"
      ? { certificateForensics: read.record }
      : { certificateForensicsRejection: read.rejection };
  }
  if (Object.hasOwn(result, "certificateForensicsRejection")) {
    if (!isTlsCertificateForensicsWireRejectionV1(result.certificateForensicsRejection)) {
      throw new Error("egress_broker_response_invalid");
    }
    return { certificateForensicsRejection: result.certificateForensicsRejection };
  }
  return {};
}

function exchange(
  socketPath: string,
  request: TransportV1BrokerRequest,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<unknown> {
  if (signal.aborted) return Promise.reject(new Error("egress_broker_aborted"));
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath);
    let receivedBytes = 0;
    const chunks: Buffer[] = [];
    const timeout = setTimeout(() => socket.destroy(new Error("egress_broker_timeout")), timeoutMs);
    const onAbort = () => socket.destroy(new Error("egress_broker_aborted"));
    signal.addEventListener("abort", onAbort, { once: true });
    const cleanup = () => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", onAbort);
    };
    socket.once("connect", () => socket.write(`${JSON.stringify(request)}\n`));
    socket.on("data", (chunk: Buffer) => {
      receivedBytes += chunk.byteLength;
      if (receivedBytes > MAX_IPC_RESPONSE_BYTES) {
        socket.destroy(new Error("egress_broker_response_invalid"));
        return;
      }
      const newline = chunk.indexOf(0x0a);
      if (newline >= 0) {
        chunks.push(chunk.subarray(0, newline));
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown);
        } catch {
          reject(new Error("egress_broker_response_invalid"));
        }
        socket.end();
      } else {
        chunks.push(chunk);
      }
    });
    socket.once("error", (error) => reject(error));
    socket.once("close", cleanup);
  });
}

function listen(server: Server, socketPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", (error: unknown) => {
      reject(new Error("egress_broker_socket_listen_failed", { cause: error }));
    });
    server.listen(socketPath, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}
