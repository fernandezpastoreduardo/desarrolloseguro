import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import { createConnection, type Socket } from "node:net";
import { dirname } from "node:path";
import {
  createPublicAuditCaptureBridgeByteBudgetV1,
  createPublicAuditCaptureBridgeFrameDecoderV1,
  encodePublicAuditCaptureBridgeFrameV1,
  encodePublicAuditCaptureBridgeTerminalFrameV1,
  PublicAuditCaptureBridgeBudgetExceededErrorV1,
  type PublicAuditCaptureBridgeByteBudgetV1,
  type PublicAuditCaptureBridgeFrameV1,
} from "./public-audit-capture-bridge-frame-v1.js";
import {
  parsePublicAuditCaptureBridgeActionResultV1,
  parsePublicAuditCaptureBridgeCloseV1,
  parsePublicAuditCaptureBridgeDecisionV1,
  parsePublicAuditCaptureBridgeIncompleteV1,
  parsePublicAuditCaptureBridgeSnapshotV1,
  parsePublicAuditCaptureBridgeStartV1,
  type PublicAuditCaptureBridgeSessionCommandV1,
  type PublicAuditCaptureBridgeScenarioV1,
  type PublicAuditCaptureBridgeSnapshotV1,
} from "./public-audit-capture-bridge-protocol-v1.js";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const DEFAULT_TIMEOUT_MS = 120_000;

export type PublicAuditCaptureBridgeClientOptionsV1 = {
  socketPath: string;
  expectedSocketUid: number;
  expectedSocketGid: number;
  analysisId: string;
  runId: string;
  requestId: string;
  hostname: string;
  targetUrl: string;
  scenario: PublicAuditCaptureBridgeScenarioV1;
  signal: AbortSignal;
  onSnapshot: (snapshot: PublicAuditCaptureBridgeSnapshotV1, png: Buffer, signal: AbortSignal) => Promise<unknown>;
  /** Production passes the analysis-scoped shared budget; the fallback is only for isolated sessions. */
  byteBudget?: PublicAuditCaptureBridgeByteBudgetV1;
  timeoutMs?: number;
};

export type PublicAuditCaptureBridgeClientResultV1 =
  | { status: "closed" }
  | { status: "incomplete"; causeCode: "capture_budget_exceeded" }
  | { status: "not_applied" | "uncertain"; causeCode: string };

/** Connects to the pre-created coordinator socket and exchanges only bounded session frames. */
export async function runPublicAuditCaptureBridgeClientV1(
  options: PublicAuditCaptureBridgeClientOptionsV1,
): Promise<PublicAuditCaptureBridgeClientResultV1> {
  validateOptions(options);
  if (options.signal.aborted) throw new Error("request_aborted");
  await assertTrustedEndpoint(options);
  if (options.signal.aborted) throw new Error("request_aborted");

  const start = parsePublicAuditCaptureBridgeStartV1({
    protocolVersion: 1,
    kind: "start",
    scenario: options.scenario,
    analysisId: options.analysisId,
    runId: options.runId,
    requestId: options.requestId,
    hostname: options.hostname,
    targetUrl: options.targetUrl,
  }, options.analysisId);

  const socket = createConnection(options.socketPath);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let interruption: Error | undefined;
  let rejectInterrupted: ((error: Error) => void) | undefined;
  const interrupted = new Promise<never>((_resolve, reject) => { rejectInterrupted = reject; });
  void interrupted.catch(() => undefined);
  const timer = setTimeout(() => {
    if (interruption) return;
    interruption = new Error("capture_timeout");
    socket.destroy();
    rejectInterrupted?.(interruption);
  }, timeoutMs);
  const onAbort = () => {
    if (interruption) return;
    interruption = new Error("request_aborted");
    socket.destroy();
    rejectInterrupted?.(interruption);
  };
  options.signal.addEventListener("abort", onAbort, { once: true });
  if (options.signal.aborted) onAbort();
  const budget = options.byteBudget ?? createPublicAuditCaptureBridgeByteBudgetV1();
  const decoder = createPublicAuditCaptureBridgeFrameDecoderV1(budget);
  const reader = new BridgeFrameReaderV1(socket, decoder, budget);
  const ids = { analysisId: start.analysisId, runId: start.runId, requestId: start.requestId };

  try {
    await waitForConnect(socket);
    await writeFrame(socket, "control", Buffer.from(JSON.stringify(start), "utf8"), budget);

    let previous: { snapshot: PublicAuditCaptureBridgeSnapshotV1; command: PublicAuditCaptureBridgeSessionCommandV1 } | undefined;
    while (true) {
      const snapshotFrame = await reader.readFrame();
      if (snapshotFrame.type !== "control") throw protocolFailure();
      const snapshotInput = parseJson(snapshotFrame);
      if (isCaptureIncomplete(snapshotInput)) {
        parsePublicAuditCaptureBridgeIncompleteV1(snapshotInput, ids, options.scenario, { source: "coordinator" });
        socket.end();
        await reader.expectEnd();
        return { status: "incomplete", causeCode: "capture_budget_exceeded" };
      }
      const snapshot = parsePublicAuditCaptureBridgeSnapshotV1(snapshotInput, ids);
      if (previous !== undefined) assertNextSnapshot(previous.snapshot, snapshot, previous.command);

      const imageFrame = await reader.readFrame();
      if (imageFrame.type !== "png") throw protocolFailure();
      const png = imageFrame.payload;
      assertPng(snapshot, png);

      const choice = await Promise.race([
        options.onSnapshot(snapshot, png, options.signal),
        interrupted,
      ]);
      if (isCloseChoice(choice)) {
        const close = parsePublicAuditCaptureBridgeCloseV1({
          protocolVersion: 1,
          kind: "close",
          analysisId: snapshot.analysisId,
          runId: snapshot.runId,
          requestId: snapshot.requestId,
          turnId: snapshot.turnId,
          snapshotId: snapshot.snapshotId,
          phase: snapshot.phase,
        }, snapshot);
        await writeFrame(socket, "control", Buffer.from(JSON.stringify(close), "utf8"), budget);
        socket.end();
        const terminal = await reader.readFrameOrEnd();
        if (terminal) {
          if (terminal.type !== "control") throw protocolFailure();
          parsePublicAuditCaptureBridgeIncompleteV1(parseJson(terminal), ids, options.scenario, { source: "coordinator" });
          await reader.expectEnd();
          return { status: "incomplete", causeCode: "capture_budget_exceeded" };
        }
        return { status: "closed" };
      }

      const decision = parsePublicAuditCaptureBridgeDecisionV1({
        protocolVersion: 1,
        kind: "decision",
        analysisId: snapshot.analysisId,
        runId: snapshot.runId,
        requestId: snapshot.requestId,
        turnId: snapshot.turnId,
        snapshotId: snapshot.snapshotId,
        phase: snapshot.phase,
        command: choice,
      }, snapshot);
      await writeFrame(socket, "control", Buffer.from(JSON.stringify(decision), "utf8"), budget);

      const resultFrame = await reader.readFrame();
      if (resultFrame.type !== "control") throw protocolFailure();
      const resultInput = parseJson(resultFrame);
      if (isCaptureIncomplete(resultInput)) {
        parsePublicAuditCaptureBridgeIncompleteV1(resultInput, ids, options.scenario, { source: "coordinator" });
        socket.end();
        await reader.expectEnd();
        return { status: "incomplete", causeCode: "capture_budget_exceeded" };
      }
      const actionResult = parsePublicAuditCaptureBridgeActionResultV1(
        resultInput, snapshot, decision.command,
      );
      if (actionResult.status !== "applied") {
        socket.end();
        await reader.expectEnd();
        return { status: actionResult.status, causeCode: actionResult.causeCode ?? "capture_protocol_failed" };
      }
      previous = { snapshot, command: decision.command };
    }
  } catch (error) {
    if (error instanceof PublicAuditCaptureBridgeBudgetExceededErrorV1) {
      try {
        const blockedFrameBytes = error.blockedFrameBytes;
        const terminal = {
          protocolVersion: 1,
          kind: "capture_incomplete",
          analysisId: start.analysisId,
          runId: start.runId,
          requestId: start.requestId,
          scenario: start.scenario,
          causeCode: "capture_budget_exceeded",
          blockedFrameBytes,
        } as const;
        const payload = Buffer.from(JSON.stringify(terminal), "utf8");
        const frame = encodePublicAuditCaptureBridgeTerminalFrameV1(payload, "worker", budget);
        reader.prepareForTerminalAcknowledgement();
        await writeBuffer(socket, frame);
        const acknowledgement = await reader.readFrame();
        if (acknowledgement.type !== "control") throw protocolFailure();
        parsePublicAuditCaptureBridgeIncompleteV1(parseJson(acknowledgement), ids, options.scenario, {
          source: "coordinator",
          expectedBlockedFrameBytes: blockedFrameBytes,
        });
        socket.end();
        await reader.expectEnd();
        return { status: "incomplete", causeCode: "capture_budget_exceeded" };
      } catch {
        socket.destroy();
        throw protocolFailure();
      }
    }
    socket.destroy();
    throw interruption ?? safeFailure(error);
  } finally {
    clearTimeout(timer);
    options.signal.removeEventListener("abort", onAbort);
    socket.destroy();
  }
}

async function assertTrustedEndpoint(options: PublicAuditCaptureBridgeClientOptionsV1): Promise<void> {
  let socket;
  let directory;
  try {
    [socket, directory] = await Promise.all([
      lstat(options.socketPath),
      lstat(dirname(options.socketPath)),
    ]);
  } catch {
    throw new Error("capture_socket_untrusted");
  }
  if (!socket.isSocket() || socket.uid !== options.expectedSocketUid || socket.gid !== options.expectedSocketGid ||
      (socket.mode & 0o777) !== 0o660 || !directory.isDirectory() ||
      directory.uid !== options.expectedSocketUid || directory.gid !== options.expectedSocketGid ||
      (directory.mode & 0o027) !== 0) {
    throw new Error("capture_socket_untrusted");
  }
}

function validateOptions(options: PublicAuditCaptureBridgeClientOptionsV1): void {
  if (!options || typeof options.socketPath !== "string" || options.socketPath.length === 0 ||
      !Number.isSafeInteger(options.expectedSocketUid) || options.expectedSocketUid < 0 ||
      !Number.isSafeInteger(options.expectedSocketGid) || options.expectedSocketGid < 0 ||
      typeof options.analysisId !== "string" || typeof options.hostname !== "string" ||
      (options.runId !== undefined && typeof options.runId !== "string") ||
      (options.requestId !== undefined && typeof options.requestId !== "string") ||
      options.scenario !== "reject" && options.scenario !== "accept_withdraw" ||
      !(options.signal instanceof AbortSignal) || typeof options.onSnapshot !== "function" ||
      (options.timeoutMs !== undefined && (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1))) {
    throw new Error("capture_configuration_invalid");
  }
}

function waitForConnect(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    const onConnect = () => { cleanup(); resolve(); };
    const onError = () => { cleanup(); reject(new Error("capture_socket_unavailable")); };
    const cleanup = () => {
      socket.removeListener("connect", onConnect);
      socket.removeListener("error", onError);
    };
    socket.once("connect", onConnect);
    socket.once("error", onError);
  });
}

function writeFrame(
  socket: Socket,
  type: "control" | "png",
  payload: Uint8Array,
  budget: ReturnType<typeof createPublicAuditCaptureBridgeByteBudgetV1>,
): Promise<void> {
  const frame = encodePublicAuditCaptureBridgeFrameV1(type, payload, budget);
  return writeBuffer(socket, frame);
}

function writeBuffer(socket: Socket, frame: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.write(frame, (error?: Error | null) => {
      if (error) reject(new Error("capture_socket_unavailable"));
      else resolve();
    });
  });
}

function parseJson(frame: PublicAuditCaptureBridgeFrameV1): unknown {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(frame.payload);
    return JSON.parse(text) as unknown;
  } catch {
    throw protocolFailure();
  }
}

function isCaptureIncomplete(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    (value as { kind?: unknown }).kind === "capture_incomplete";
}

function assertPng(snapshot: PublicAuditCaptureBridgeSnapshotV1, png: Buffer): void {
  if (png.byteLength !== snapshot.screenshotBytes || !png.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) ||
      createHash("sha256").update(png).digest("hex") !== snapshot.screenshotSha256) throw protocolFailure();
}

function assertNextSnapshot(
  previous: PublicAuditCaptureBridgeSnapshotV1,
  next: PublicAuditCaptureBridgeSnapshotV1,
  command: PublicAuditCaptureBridgeSessionCommandV1,
): void {
  const turnAfter: Record<string, { turnId: number; phase: string }> = {
    reject: { turnId: 2, phase: "rejected" },
    accept: { turnId: 2, phase: "accepted" },
    reload_after_accept: { turnId: 3, phase: "accepted" },
    withdraw: { turnId: 4, phase: "after_withdrawal" },
    reload_after_withdrawal: { turnId: 5, phase: "after_withdrawal_reload" },
  };
  const expected = turnAfter[command.kind];
  if (!expected || next.turnId !== expected.turnId || next.phase !== expected.phase ||
      next.turnId <= previous.turnId || next.analysisId !== previous.analysisId ||
      next.runId !== previous.runId || next.requestId !== previous.requestId) throw protocolFailure();
}

function isCloseChoice(value: unknown): value is { kind: "close" } {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === 1 && (value as { kind?: unknown }).kind === "close";
}

function protocolFailure(): Error {
  return new Error("capture_protocol_failed");
}

function safeFailure(error: unknown): Error {
  if (error instanceof Error && [
    "request_aborted", "capture_timeout", "capture_socket_untrusted", "capture_socket_unavailable",
    "capture_configuration_invalid", "capture_protocol_failed", "public_audit_capture_bridge_budget_exceeded",
  ].includes(error.message)) return error;
  if (error instanceof Error && error.message === "public_audit_capture_bridge_frame_truncated") return protocolFailure();
  return protocolFailure();
}

class BridgeFrameReaderV1 {
  private readonly frames: PublicAuditCaptureBridgeFrameV1[] = [];
  private ended = false;
  private failure: Error | undefined;
  private waiter: (() => void) | undefined;

  constructor(
    socket: Socket,
    private decoder: ReturnType<typeof createPublicAuditCaptureBridgeFrameDecoderV1>,
    private readonly decoderBudget: ReturnType<typeof createPublicAuditCaptureBridgeByteBudgetV1>,
  ) {
    socket.on("data", (chunk: Buffer) => {
      try {
        this.frames.push(...this.decoder.feed(chunk));
      } catch (error) {
        this.failure = error instanceof Error ? error : protocolFailure();
        if (!(this.failure instanceof PublicAuditCaptureBridgeBudgetExceededErrorV1)) {
          socket.destroy();
        }
      }
      this.wake();
    });
    socket.once("end", () => {
      try { this.decoder.finish(); } catch { this.failure = protocolFailure(); }
      this.ended = true;
      this.wake();
    });
    socket.once("error", () => {
      this.failure ??= new Error("capture_socket_unavailable");
      this.wake();
    });
    socket.once("close", () => {
      if (!this.ended && !this.failure) this.failure = new Error("capture_socket_unavailable");
      this.wake();
    });
  }

  async readFrame(): Promise<PublicAuditCaptureBridgeFrameV1> {
    while (this.frames.length === 0 && !this.ended && !this.failure) await this.wait();
    if (this.failure) throw this.failure;
    if (this.frames.length === 0) throw new Error("capture_socket_unavailable");
    return this.frames.shift() as PublicAuditCaptureBridgeFrameV1;
  }

  async readFrameOrEnd(): Promise<PublicAuditCaptureBridgeFrameV1 | null> {
    while (this.frames.length === 0 && !this.ended && !this.failure) await this.wait();
    if (this.failure) throw this.failure;
    return this.frames.shift() ?? null;
  }

  prepareForTerminalAcknowledgement(): void {
    if (this.failure && !(this.failure instanceof PublicAuditCaptureBridgeBudgetExceededErrorV1)) throw this.failure;
    if (this.frames.length > 0) throw protocolFailure();
    this.failure = undefined;
    this.decoder = createPublicAuditCaptureBridgeFrameDecoderV1(this.decoderBudget, "coordinator");
  }

  async expectEnd(): Promise<void> {
    while (!this.ended && !this.failure) await this.wait();
    if (this.failure || this.frames.length !== 0) throw this.failure ?? protocolFailure();
  }

  private wait(): Promise<void> {
    return new Promise((resolve) => { this.waiter = resolve; });
  }

  private wake(): void {
    const waiter = this.waiter;
    this.waiter = undefined;
    waiter?.();
  }
}
