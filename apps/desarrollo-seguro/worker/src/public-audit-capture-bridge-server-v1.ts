import { randomUUID, createHash } from "node:crypto";
import { chmod, lstat, stat, unlink } from "node:fs/promises";
import { dirname } from "node:path";
import { createServer, type Server, type Socket } from "node:net";
import {
  createPublicAuditCaptureBridgeByteBudgetV1,
  createPublicAuditCaptureBridgeFrameDecoderV1,
  encodePublicAuditCaptureBridgeFrameV1,
  type PublicAuditCaptureBridgeFrameV1,
} from "./public-audit-capture-bridge-frame-v1.js";
import {
  parsePublicAuditCaptureBridgeActionResultV1,
  parsePublicAuditCaptureBridgeCloseV1,
  parsePublicAuditCaptureBridgeDecisionV1,
  parsePublicAuditCaptureBridgeSnapshotV1,
  parsePublicAuditCaptureBridgeStartV1,
  PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1,
  type PublicAuditCaptureBridgeActionResultV1,
  type PublicAuditCaptureBridgeDecisionV1,
  type PublicAuditCaptureBridgePhaseV1,
  type PublicAuditCaptureBridgeSessionCommandV1,
  type PublicAuditCaptureBridgeSnapshotV1,
} from "./public-audit-capture-bridge-protocol-v1.js";

const DEFAULT_MAX_CONNECTIONS = 1;
const DEFAULT_SESSION_TIMEOUT_MS = 120_000;
const SOCKET_MODE = 0o660;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export type PublicAuditCaptureBridgeSnapshotInputV1 = {
  phase: PublicAuditCaptureBridgePhaseV1;
  turnId: PublicAuditCaptureBridgeSnapshotV1["turnId"];
  viewport: PublicAuditCaptureBridgeSnapshotV1["viewport"];
  nodes: PublicAuditCaptureBridgeSnapshotV1["nodes"];
  png: Buffer;
};

export type PublicAuditCaptureBridgeActionOutcomeV1 = {
  status: "applied" | "not_applied" | "uncertain";
  causeCode: string | null;
};

export type PublicAuditCaptureBridgeSessionV1 = {
  captureSnapshot(signal: AbortSignal): Promise<PublicAuditCaptureBridgeSnapshotInputV1>;
  apply(command: PublicAuditCaptureBridgeSessionCommandV1, signal: AbortSignal): Promise<PublicAuditCaptureBridgeActionOutcomeV1>;
  close(): Promise<void>;
};

export type PublicAuditCaptureBridgeServerV1Options = {
  socketPath: string;
  socketUid: number;
  socketGid: number;
  authorizeHostname: (hostname: string, signal: AbortSignal) => Promise<void>;
  isClaimedAnalysisId: (analysisId: string) => boolean;
  createSession: (hostname: string, signal: AbortSignal) => Promise<PublicAuditCaptureBridgeSessionV1>;
  onDiagnostic?: (event: PublicAuditCaptureBridgeServerDiagnosticV1) => void;
  maxConnections?: number;
  sessionTimeoutMs?: number;
};

export type PublicAuditCaptureBridgeServerDiagnosticV1 = {
  stage: "start_validation" | "destination_authorization" | "session_setup" | "snapshot_capture" | "decision" | "transport" | "cleanup";
  causeCode: "capture_protocol_failed" | "capture_budget_exceeded" | "capture_network_failed" | "capture_observation_incomplete" | "capture_timeout" | "capture_cleanup_failed";
};

/** Serves bounded, ephemeral capture sessions over a dedicated protected Unix socket. */
export async function listenPublicAuditCaptureBridgeServerV1(
  options: PublicAuditCaptureBridgeServerV1Options,
): Promise<{ close: () => Promise<void> }> {
  validateOptions(options);
  await assertPrivateDirectory(options.socketPath, options.socketUid, options.socketGid);
  const server = createServer();
  const clients = new Set<Socket>();
  const tasks = new Set<Promise<void>>();
  let activeConnections = 0;
  let closing = false;
  const maxConnections = options.maxConnections ?? DEFAULT_MAX_CONNECTIONS;
  const sessionTimeoutMs = options.sessionTimeoutMs ?? DEFAULT_SESSION_TIMEOUT_MS;
  let endpointIdentity: { dev: number; ino: number } | undefined;

  server.on("connection", (socket) => {
    if (closing || activeConnections >= maxConnections) {
      socket.destroy();
      return;
    }
    activeConnections += 1;
    clients.add(socket);
    const task = handleConnection(socket, options, sessionTimeoutMs).finally(() => {
      activeConnections -= 1;
      clients.delete(socket);
      tasks.delete(task);
    });
    tasks.add(task);
  });

  await listen(server, options.socketPath);
  try {
    await chmod(options.socketPath, SOCKET_MODE);
    const socket = await lstat(options.socketPath);
    if (!socket.isSocket() || socket.uid !== options.socketUid || socket.gid !== options.socketGid ||
        (socket.mode & 0o777) !== SOCKET_MODE) throw new Error("socket_untrusted");
    endpointIdentity = { dev: socket.dev, ino: socket.ino };
  } catch {
    await closeServer(server);
    await unlinkOwnedSocket(options.socketPath, endpointIdentity);
    throw new Error("public_audit_capture_bridge_socket_setup_failed");
  }

  return {
    close: async () => {
      if (closing) return;
      closing = true;
      for (const client of clients) client.destroy();
      await closeServer(server);
      await Promise.allSettled([...tasks]);
      await unlinkOwnedSocket(options.socketPath, endpointIdentity);
    },
  };
}

async function handleConnection(
  socket: Socket,
  options: PublicAuditCaptureBridgeServerV1Options,
  sessionTimeoutMs: number,
): Promise<void> {
  const controller = new AbortController();
  const budget = createPublicAuditCaptureBridgeByteBudgetV1();
  const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(budget);
  const reader = new BridgeFrameReaderV1(socket, decoder);
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
    socket.destroy();
  }, sessionTimeoutMs);
  let session: PublicAuditCaptureBridgeSessionV1 | undefined;
  let finished = false;
  let terminal = false;
  let currentStage: PublicAuditCaptureBridgeServerDiagnosticV1["stage"] = "start_validation";
  let failureCode: PublicAuditCaptureBridgeServerDiagnosticV1["causeCode"] = "capture_protocol_failed";
  const onClose = () => controller.abort();
  socket.once("close", onClose);

  try {
    const startFrame = await reader.readFrame();
    if (startFrame.type !== "control") throw protocolFailure();
    const rawStart = parseJson(startFrame.payload);
    if (!isRecord(rawStart) || typeof rawStart.analysisId !== "string") throw protocolFailure();
    const start = parsePublicAuditCaptureBridgeStartV1(rawStart, rawStart.analysisId);
    if (reader.hasQueuedFrame()) throw protocolFailure();
    if (!options.isClaimedAnalysisId(start.analysisId)) throw protocolFailure();

    currentStage = "destination_authorization";
    failureCode = "capture_network_failed";
    await options.authorizeHostname(start.hostname, controller.signal);
    if (controller.signal.aborted) throw protocolFailure();
    currentStage = "session_setup";
    failureCode = "capture_observation_incomplete";
    session = await options.createSession(start.hostname, controller.signal);
    if (controller.signal.aborted) throw protocolFailure();

    const ids = { analysisId: start.analysisId, runId: start.runId, requestId: start.requestId };
    currentStage = "snapshot_capture";
    failureCode = "capture_observation_incomplete";
    let snapshot = await captureAndSendSnapshot(session, ids, socket, budget, controller.signal);
    while (!finished) {
      const frame = await reader.readFrame();
      if (frame.type !== "control") throw protocolFailure();
      const input = parseJson(frame.payload);
      if (isRecord(input) && input.kind === "close") {
        parsePublicAuditCaptureBridgeCloseV1(input, snapshot);
        if (reader.hasQueuedFrame()) throw protocolFailure();
        finished = true;
        terminal = true;
        break;
      }

      currentStage = "decision";
      failureCode = "capture_protocol_failed";
      const decision = parsePublicAuditCaptureBridgeDecisionV1(input, snapshot);
      const outcome = await session.apply(decision.command, controller.signal);
      if (controller.signal.aborted) throw protocolFailure();
      const result = createActionResult(decision, outcome);
      const parsedResult = parsePublicAuditCaptureBridgeActionResultV1(result, snapshot, decision.command);
      await writeFrame(socket, "control", parsedResult, budget);
      if (parsedResult.status !== "applied") {
        finished = true;
        terminal = true;
        break;
      }
      currentStage = "snapshot_capture";
      failureCode = "capture_observation_incomplete";
      snapshot = await captureAndSendSnapshot(session, ids, socket, budget, controller.signal);
    }
  } catch (error) {
    const code = error instanceof Error && error.message === "public_audit_capture_bridge_budget_exceeded"
      ? "capture_budget_exceeded"
      : controller.signal.aborted ? "capture_timeout" : failureCode;
    const stage = controller.signal.aborted && !timedOut ? "transport" : currentStage;
    reportDiagnostic(options, stage, code);
  } finally {
    clearTimeout(timeout);
    socket.removeListener("close", onClose);
    controller.abort();
    try { await session?.close(); } catch {
      reportDiagnostic(options, "cleanup", "capture_cleanup_failed");
      terminal = false;
    }
    if (terminal) socket.end();
    else socket.destroy();
  }
}

async function captureAndSendSnapshot(
  session: PublicAuditCaptureBridgeSessionV1,
  ids: { analysisId: string; runId: string; requestId: string },
  socket: Socket,
  budget: ReturnType<typeof createPublicAuditCaptureBridgeByteBudgetV1>,
  signal: AbortSignal,
): Promise<PublicAuditCaptureBridgeSnapshotV1> {
  const captured = await session.captureSnapshot(signal);
  if (signal.aborted || !Buffer.isBuffer(captured.png) || captured.png.byteLength < PNG_SIGNATURE.byteLength ||
      !captured.png.subarray(0, PNG_SIGNATURE.byteLength).equals(PNG_SIGNATURE)) throw protocolFailure();
  const snapshot = parsePublicAuditCaptureBridgeSnapshotV1({
    protocolVersion: PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1,
    kind: "snapshot",
    ...ids,
    turnId: captured.turnId,
    snapshotId: randomUUID(),
    phase: captured.phase,
    viewport: captured.viewport,
    nodes: captured.nodes,
    screenshotBytes: captured.png.byteLength,
    screenshotSha256: createHash("sha256").update(captured.png).digest("hex"),
  }, ids);
  await writeFrame(socket, "control", snapshot, budget);
  await writeBytesFrame(socket, captured.png, budget);
  return snapshot;
}

function createActionResult(
  decision: PublicAuditCaptureBridgeDecisionV1,
  outcome: PublicAuditCaptureBridgeActionOutcomeV1,
): PublicAuditCaptureBridgeActionResultV1 {
  return {
    protocolVersion: PUBLIC_AUDIT_CAPTURE_BRIDGE_PROTOCOL_VERSION_V1,
    kind: "action_result",
    analysisId: decision.analysisId,
    runId: decision.runId,
    requestId: decision.requestId,
    turnId: decision.turnId,
    snapshotId: decision.snapshotId,
    phase: decision.phase,
    commandKind: decision.command.kind,
    status: outcome.status,
    causeCode: outcome.causeCode,
  };
}

async function writeFrame(
  socket: Socket,
  type: "control",
  value: unknown,
  budget: ReturnType<typeof createPublicAuditCaptureBridgeByteBudgetV1>,
): Promise<void> {
  let payload: Buffer;
  try { payload = Buffer.from(JSON.stringify(value), "utf8"); } catch { throw protocolFailure(); }
  await writeBuffer(socket, encodePublicAuditCaptureBridgeFrameV1(type, payload, budget));
}

async function writeBytesFrame(
  socket: Socket,
  payload: Buffer,
  budget: ReturnType<typeof createPublicAuditCaptureBridgeByteBudgetV1>,
): Promise<void> {
  await writeBuffer(socket, encodePublicAuditCaptureBridgeFrameV1("png", payload, budget));
}

function writeBuffer(socket: Socket, buffer: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    if (socket.destroyed) return reject(protocolFailure());
    socket.write(buffer, (error) => error ? reject(protocolFailure()) : resolve());
  });
}

class BridgeFrameReaderV1 {
  private readonly queue: PublicAuditCaptureBridgeFrameV1[] = [];
  private readonly waiters: Array<{ resolve: (frame: PublicAuditCaptureBridgeFrameV1) => void; reject: (error: Error) => void }> = [];
  private failure: Error | undefined;

  constructor(
    socket: Socket,
    decoder: ReturnType<typeof createPublicAuditCaptureBridgeFrameDecoderV1>,
  ) {
    socket.on("data", (chunk: Buffer | string) => {
      try {
        this.queue.push(...decoder.feed(Buffer.from(chunk)));
        this.flush();
      } catch (error) {
        this.fail(error instanceof Error && error.message === "public_audit_capture_bridge_budget_exceeded"
          ? error : protocolFailure());
        socket.destroy();
      }
    });
    socket.once("end", () => {
      try { decoder.finish(); } catch { this.fail(protocolFailure()); return; }
      this.fail(protocolFailure());
    });
    socket.once("error", () => this.fail(protocolFailure()));
    socket.once("close", () => this.fail(protocolFailure()));
  }

  readFrame(): Promise<PublicAuditCaptureBridgeFrameV1> {
    const queued = this.queue.shift();
    if (queued) return Promise.resolve(queued);
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }));
  }

  hasQueuedFrame(): boolean { return this.queue.length > 0; }

  private flush(): void {
    while (this.queue.length > 0 && this.waiters.length > 0) {
      const waiter = this.waiters.shift();
      const frame = this.queue.shift();
      if (waiter && frame) waiter.resolve(frame);
    }
  }

  private fail(error: Error): void {
    if (this.failure) return;
    this.failure = error;
    for (const waiter of this.waiters.splice(0)) waiter.reject(error);
  }
}

function parseJson(payload: Buffer): unknown {
  try {
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(payload);
    return JSON.parse(decoded) as unknown;
  } catch { throw protocolFailure(); }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function protocolFailure(): Error { return new Error("public_audit_capture_bridge_protocol_failed"); }

function reportDiagnostic(
  options: PublicAuditCaptureBridgeServerV1Options,
  stage: PublicAuditCaptureBridgeServerDiagnosticV1["stage"],
  causeCode: PublicAuditCaptureBridgeServerDiagnosticV1["causeCode"],
): void {
  try { options.onDiagnostic?.({ stage, causeCode }); } catch { /* Diagnostics cannot affect cleanup. */ }
}

function validateOptions(options: PublicAuditCaptureBridgeServerV1Options): void {
  if (process.platform === "win32" || options.socketPath.length === 0 ||
      !Number.isSafeInteger(options.socketUid) || options.socketUid < 0 ||
      !Number.isSafeInteger(options.socketGid) || options.socketGid < 0 ||
      !Number.isSafeInteger(options.maxConnections ?? DEFAULT_MAX_CONNECTIONS) ||
      (options.maxConnections ?? DEFAULT_MAX_CONNECTIONS) < 1 ||
      !Number.isSafeInteger(options.sessionTimeoutMs ?? DEFAULT_SESSION_TIMEOUT_MS) ||
      (options.sessionTimeoutMs ?? DEFAULT_SESSION_TIMEOUT_MS) < 1 ||
      typeof options.authorizeHostname !== "function" || typeof options.isClaimedAnalysisId !== "function" ||
      typeof options.createSession !== "function") throw new Error("public_audit_capture_bridge_config_invalid");
}

async function assertPrivateDirectory(socketPath: string, expectedUid: number, expectedGid: number): Promise<void> {
  let directory;
  try { directory = await stat(dirname(socketPath)); } catch { throw new Error("public_audit_capture_bridge_socket_untrusted"); }
  if (!directory.isDirectory() || directory.uid !== expectedUid || directory.gid !== expectedGid ||
      (directory.mode & 0o027) !== 0) throw new Error("public_audit_capture_bridge_socket_untrusted");
}

function listen(server: Server, socketPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = () => { server.removeListener("listening", onListening); reject(new Error("public_audit_capture_bridge_socket_setup_failed")); };
    const onListening = () => { server.removeListener("error", onError); resolve(); };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(socketPath);
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    if (!server.listening) return resolve();
    server.close(() => resolve());
  });
}

async function unlinkOwnedSocket(
  socketPath: string,
  expected: { dev: number; ino: number } | undefined,
): Promise<void> {
  if (!expected) return;
  const current = await lstat(socketPath).catch(() => null);
  if (current?.isSocket() && current.dev === expected.dev && current.ino === expected.ino) {
    await unlink(socketPath).catch(() => undefined);
  }
}
