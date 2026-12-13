import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { dockerCommandArguments } from "./runtime-container-arguments.js";
import {
  createPublicAuditCaptureFrameDecoderV2,
  encodePublicAuditCaptureFrameV2,
  type PublicAuditCaptureFrameHeaderV2,
  type PublicAuditCaptureFrameV2,
} from "./public-audit-capture-frame-codec-v2.js";

export const PUBLIC_AUDIT_CAPTURE_DUPLEX_TURN_TIMEOUT_MS_V2 = 30_000;
export const PUBLIC_AUDIT_CAPTURE_DUPLEX_KILL_GRACE_MS_V2 = 1_000;
export const PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_STDERR_BYTES_V2 = 4 * 1024;
export const PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_READ_CHUNK_BYTES_V2 = 1024 * 1024;

export type PublicAuditCaptureDuplexSpawnV2 = (
  command: string,
  args: string[],
  options: { stdio: ["pipe", "pipe", "pipe"] },
) => ChildProcessWithoutNullStreams;

export type PublicAuditCaptureDuplexCommonOptionsV2 = {
  deadlineAt: number;
  signal?: AbortSignal;
  now?: () => number;
  turnTimeoutMs?: number;
  killGraceMs?: number;
  authorizeHeader: (header: PublicAuditCaptureFrameHeaderV2, encodedHeaderBytes: number) => boolean;
};

export type PublicAuditCaptureDuplexProcessOptionsV2 = PublicAuditCaptureDuplexCommonOptionsV2 & {
  dockerBinary: string;
  dockerSocketPath: string;
  args: string[];
  spawnProcess?: PublicAuditCaptureDuplexSpawnV2;
};

export type PublicAuditCaptureDuplexExitV2 = {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  eofAtFrameBoundary: true;
};

export type PublicAuditCaptureDuplexProcessV2 = {
  sendFrame(frame: PublicAuditCaptureFrameV2): Promise<void>;
  /** Returns null only for clean EOF between frames. One frame is delivered per call. */
  receiveFrame(): Promise<PublicAuditCaptureFrameV2 | null>;
  /** Ends stdin and waits for clean EOF plus a zero child exit. */
  close(): Promise<PublicAuditCaptureDuplexExitV2>;
  /** Terminates this Docker CLI process; resource cleanup belongs to its caller. */
  terminate(): Promise<void>;
};

/** Opens a binary Docker CLI duplex process for the V2 frame protocol. */
export async function openPublicAuditCaptureDuplexProcessV2(
  options: PublicAuditCaptureDuplexProcessOptionsV2,
): Promise<PublicAuditCaptureDuplexProcessV2> {
  validateOptions(options);
  if (options.signal?.aborted) throw new Error("capture_cancelled");
  let child: ChildProcessWithoutNullStreams;
  try {
    child = (options.spawnProcess ?? spawn)(options.dockerBinary,
      dockerCommandArguments(options.dockerSocketPath, options.args), { stdio: ["pipe", "pipe", "pipe"] });
  } catch {
    throw new Error("capture_protocol_failed");
  }
  const process = new DockerCaptureDuplexV2(child, options);
  process.start();
  return process;
}

/** Wraps an executor child that is already attached and has passed runtime inspection. */
export async function adoptPublicAuditCaptureDuplexChildV2(
  child: ChildProcessWithoutNullStreams,
  options: PublicAuditCaptureDuplexCommonOptionsV2,
): Promise<PublicAuditCaptureDuplexProcessV2> {
  validateCommonOptions(options);
  if (options.signal?.aborted) throw new Error("capture_cancelled");
  if (!isOpenDuplexChild(child)) throw new Error("capture_protocol_failed");
  const process = new DockerCaptureDuplexV2(child, options);
  process.start();
  return process;
}

class DockerCaptureDuplexV2 implements PublicAuditCaptureDuplexProcessV2 {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly options: PublicAuditCaptureDuplexCommonOptionsV2;
  private readonly now: () => number;
  private readonly turnTimeoutMs: number;
  private readonly killGraceMs: number;
  private readonly decoder;
  private readonly closed: Promise<{ exitCode: number | null; signal: NodeJS.Signals | null }>;
  private resolveClosed!: (value: { exitCode: number | null; signal: NodeJS.Signals | null }) => void;
  private waiter: { resolve: (frame: PublicAuditCaptureFrameV2 | null) => void; reject: (error: Error) => void; timer: NodeJS.Timeout } | null = null;
  private pendingChunk: Uint8Array | null = null;
  private remainder: Uint8Array | null = null;
  private failure: Error | null = null;
  private processClosed = false;
  private stdoutEnded = false;
  private decoderFinished = false;
  private stdinEnded = false;
  private writeInProgress = false;
  private closeRequested = false;
  private timeout: NodeJS.Timeout | null = null;
  private killTimeout: NodeJS.Timeout | null = null;
  private stderrBytes = 0;

  constructor(child: ChildProcessWithoutNullStreams, options: PublicAuditCaptureDuplexCommonOptionsV2) {
    this.child = child;
    this.options = options;
    this.now = options.now ?? (() => performance.now());
    this.turnTimeoutMs = options.turnTimeoutMs ?? PUBLIC_AUDIT_CAPTURE_DUPLEX_TURN_TIMEOUT_MS_V2;
    this.killGraceMs = options.killGraceMs ?? PUBLIC_AUDIT_CAPTURE_DUPLEX_KILL_GRACE_MS_V2;
    this.decoder = createPublicAuditCaptureFrameDecoderV2({
      authorize: (header, bytes) => options.authorizeHeader(header, bytes),
    });
    this.closed = new Promise((resolve) => { this.resolveClosed = resolve; });
  }

  start(): void {
    this.child.stdout.on("data", (value: Buffer) => this.onStdout(value));
    this.child.stdout.once("end", this.onStdoutEnd);
    this.child.stderr.on("data", (value: Buffer) => {
      this.stderrBytes = Math.min(PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_STDERR_BYTES_V2, this.stderrBytes + value.byteLength);
    });
    this.child.stdin.on("error", () => this.fail("capture_protocol_failed"));
    this.child.once("error", () => this.fail("capture_protocol_failed"));
    this.child.once("close", (exitCode: number | null, signal: NodeJS.Signals | null) => this.onClose(exitCode, signal));
    this.options.signal?.addEventListener("abort", this.onAbort, { once: true });
    if (this.options.signal?.aborted) this.onAbort();
    const remaining = this.remainingMs();
    if (remaining <= 0) this.fail("capture_timeout");
    else this.timeout = setTimeout(() => this.fail("capture_timeout"), remaining);
  }

  async sendFrame(frame: PublicAuditCaptureFrameV2): Promise<void> {
    this.throwIfFailed();
    if (this.processClosed || this.stdinEnded || this.closeRequested || this.writeInProgress) this.failAndThrow("capture_protocol_failed");
    let encoded: Buffer;
    try { encoded = encodePublicAuditCaptureFrameV2(frame); }
    catch { this.failAndThrow("capture_protocol_failed"); }
    this.writeInProgress = true;
    try {
      await this.withTurnDeadline<void>((resolve, reject) => {
        let writeDone = false;
        let drainDone = false;
        const finish = (error?: Error): void => {
          if (error) return reject(error);
          if (writeDone && drainDone) resolve();
        };
        const onDrain = (): void => {
          drainDone = true;
          finish();
        };
        try {
          const writable = this.child.stdin.write(encoded!, (error?: Error | null) => {
            if (error) { finish(new Error("capture_protocol_failed")); return; }
            writeDone = true;
            finish();
          });
          drainDone = writable;
          if (!writable) this.child.stdin.once("drain", onDrain);
          finish();
        } catch {
          finish(new Error("capture_protocol_failed"));
        }
      });
    } catch {
      const code = this.failure?.message === "capture_timeout" ? "capture_timeout"
        : this.failure?.message === "capture_cancelled" ? "capture_cancelled" : "capture_protocol_failed";
      this.fail(code);
      throw new Error(code);
    } finally {
      this.writeInProgress = false;
    }
  }

  receiveFrame(): Promise<PublicAuditCaptureFrameV2 | null> {
    this.throwIfFailed();
    if (this.waiter) return Promise.reject(new Error("capture_protocol_failed"));
    const next = this.remainder ?? this.pendingChunk;
    if (next) {
      this.remainder = null;
      this.pendingChunk = null;
      const frame = this.decode(next);
      if (frame) return Promise.resolve(frame);
      if (this.failure) return Promise.reject(new Error(this.failure.message));
      if (this.stdoutEnded && this.processClosed) return this.finishAtEof();
      this.child.stdout.resume();
    } else if (this.stdoutEnded && this.processClosed) {
      return this.finishAtEof();
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.fail("capture_timeout"), this.nextTimeoutMs());
      this.waiter = { resolve, reject, timer };
      this.child.stdout.resume();
    });
  }

  async close(): Promise<PublicAuditCaptureDuplexExitV2> {
    this.throwIfFailed();
    if (this.closeRequested || this.writeInProgress) this.failAndThrow("capture_protocol_failed");
    this.closeRequested = true;
    this.stdinEnded = true;
    this.child.stdin.end();
    let result: { exitCode: number | null; signal: NodeJS.Signals | null };
    try {
      result = await this.withTurnDeadline((resolve) => {
        void this.closed.then(resolve);
      });
    } catch {
      const code = this.failure?.message === "capture_timeout" ? "capture_timeout"
        : this.failure?.message === "capture_cancelled" ? "capture_cancelled" : "capture_protocol_failed";
      this.fail(code);
      throw new Error(code);
    }
    this.throwIfFailed();
    if (!this.stdoutEnded || !this.decoderFinished || result.exitCode !== 0) this.failAndThrow("capture_protocol_failed");
    this.cleanup();
    return { ...result, eofAtFrameBoundary: true };
  }

  async terminate(): Promise<void> {
    if (this.processClosed) { this.cleanup(); return; }
    this.fail("capture_cancelled");
    try {
      await this.withFixedTimeout(this.closed, this.killGraceMs * 2);
    } catch {
      this.cleanup();
      throw new Error("capture_cleanup_failed");
    }
    this.cleanup();
  }

  private onStdoutEnd = (): void => {
    this.stdoutEnded = true;
    if (!this.waiter && !this.remainder && !this.pendingChunk) this.finishDecoder();
    if (this.waiter && !this.remainder && !this.pendingChunk) {
      const boundary = this.finishDecoder();
      if (!boundary) this.takeWaiter()?.reject(this.failure ?? new Error("capture_protocol_failed"));
      else if (this.processClosed) this.takeWaiter()?.resolve(null);
    }
  };

  private onStdout(chunk: Buffer): void {
    if (this.failure) return;
    if (chunk.byteLength > PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_READ_CHUNK_BYTES_V2 || this.pendingChunk || this.remainder) {
      this.fail("capture_protocol_failed");
      return;
    }
    this.child.stdout.pause();
    if (!this.waiter) {
      this.pendingChunk = chunk;
      return;
    }
    const frame = this.decode(chunk);
    if (frame) {
      this.takeWaiter()?.resolve(frame);
      return;
    }
    if (this.stdoutEnded) {
      const waiter = this.takeWaiter();
      if (waiter && this.finishDecoder()) waiter.resolve(null);
      else waiter?.reject(this.failure ?? new Error("capture_protocol_failed"));
      return;
    }
    this.child.stdout.resume();
  }

  private decode(chunk: Uint8Array): PublicAuditCaptureFrameV2 | null {
    try {
      const result = this.decoder.push(chunk);
      this.remainder = result.remainder.byteLength > 0 ? result.remainder : null;
      return result.frame;
    } catch {
      this.fail("capture_protocol_failed");
      return null;
    }
  }

  private finishAtEof(): Promise<null> {
    if (this.finishDecoder()) return Promise.resolve(null);
    return Promise.reject(this.failure ?? new Error("capture_protocol_failed"));
  }

  private finishDecoder(): boolean {
    if (this.failure) return false;
    if (this.decoderFinished) return true;
    try {
      this.decoder.finish();
      this.decoderFinished = true;
      return true;
    } catch {
      this.fail("capture_protocol_failed");
      return false;
    }
  }

  private onClose(exitCode: number | null, signal: NodeJS.Signals | null): void {
    this.processClosed = true;
    this.cleanup();
    this.stdoutEnded = true;
    if (!this.remainder && !this.pendingChunk && !this.decoderFinished && !this.failure) this.finishDecoder();
    if (!this.closeRequested || exitCode !== 0) this.fail("capture_protocol_failed");
    if (this.waiter && !this.failure && (this.remainder || this.pendingChunk)) this.fail("capture_protocol_failed");
    if (this.waiter && !this.failure && this.finishDecoder()) this.takeWaiter()?.resolve(null);
    else if (this.waiter && this.failure) this.takeWaiter()?.reject(this.failure);
    this.resolveClosed({ exitCode, signal });
  }

  private fail(code: "capture_protocol_failed" | "capture_timeout" | "capture_cancelled" | "capture_cleanup_failed"): void {
    if (this.failure) return;
    this.failure = new Error(code);
    this.child.stdout.pause();
    if (!this.processClosed) {
      try { this.child.kill("SIGTERM"); } catch { /* The owning runtime retains scoped Docker cleanup. */ }
      this.killTimeout ??= setTimeout(() => {
        if (!this.processClosed) {
          try { this.child.kill("SIGKILL"); } catch { /* The owning runtime retains scoped Docker cleanup. */ }
        }
      }, this.killGraceMs);
    }
    const waiter = this.takeWaiter();
    waiter?.reject(this.failure);
  }

  private failAndThrow(code: "capture_protocol_failed"): never {
    this.fail(code);
    throw new Error(code);
  }

  private throwIfFailed(): void {
    if (this.options.signal?.aborted) this.fail("capture_cancelled");
    if (this.remainingMs() <= 0) this.fail("capture_timeout");
    if (this.failure) throw new Error(this.failure.message);
  }

  private withTurnDeadline<T>(operation: (resolve: (value: T) => void, reject: (error: Error) => void) => void): Promise<T> {
    const timeoutMs = this.nextTimeoutMs();
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { this.fail("capture_timeout"); reject(new Error("capture_timeout")); }, timeoutMs);
      const onAbort = (): void => { this.fail("capture_cancelled"); reject(new Error("capture_cancelled")); };
      const cleanup = (): void => {
        clearTimeout(timer);
        this.options.signal?.removeEventListener("abort", onAbort);
      };
      this.options.signal?.addEventListener("abort", onAbort, { once: true });
      operation((value) => { cleanup(); resolve(value); }, (error) => { cleanup(); reject(error); });
      if (this.options.signal?.aborted) onAbort();
    });
  }

  private withFixedTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("capture_cleanup_failed")), timeoutMs);
      promise.then((value) => { clearTimeout(timer); resolve(value); }, (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error("capture_cleanup_failed"));
      });
    });
  }

  private nextTimeoutMs(): number {
    return Math.max(1, Math.min(this.turnTimeoutMs, this.remainingMs()));
  }

  private remainingMs(): number {
    let now: number;
    try { now = this.now(); } catch { return 0; }
    return Number.isFinite(now) ? this.options.deadlineAt - now : 0;
  }

  private takeWaiter(): typeof this.waiter {
    const waiter = this.waiter;
    this.waiter = null;
    if (waiter) clearTimeout(waiter.timer);
    return waiter;
  }

  private cleanup(): void {
    if (this.timeout) clearTimeout(this.timeout);
    if (this.killTimeout) clearTimeout(this.killTimeout);
    this.options.signal?.removeEventListener("abort", this.onAbort);
  }

  private onAbort = (): void => this.fail("capture_cancelled");
}

function validateOptions(options: PublicAuditCaptureDuplexProcessOptionsV2): void {
  if (!options || typeof options.dockerBinary !== "string" || options.dockerBinary.length === 0 ||
      options.dockerBinary.includes("\0") || typeof options.dockerSocketPath !== "string" ||
      options.dockerSocketPath.length === 0 || options.dockerSocketPath.includes("\0") ||
      !Array.isArray(options.args) || options.args.some((argument) => typeof argument !== "string" || argument.includes("\0"))) {
    throw new Error("capture_protocol_failed");
  }
  validateCommonOptions(options);
}

function validateCommonOptions(options: PublicAuditCaptureDuplexCommonOptionsV2): void {
  if (!options || !Number.isFinite(options.deadlineAt) || options.deadlineAt < 0 ||
      options.signal !== undefined && !(options.signal instanceof AbortSignal) ||
      options.now !== undefined && typeof options.now !== "function" ||
      options.authorizeHeader === undefined || typeof options.authorizeHeader !== "function") {
    throw new Error("capture_protocol_failed");
  }
  const now = options.now?.() ?? performance.now();
  const turnTimeoutMs = options.turnTimeoutMs ?? PUBLIC_AUDIT_CAPTURE_DUPLEX_TURN_TIMEOUT_MS_V2;
  const killGraceMs = options.killGraceMs ?? PUBLIC_AUDIT_CAPTURE_DUPLEX_KILL_GRACE_MS_V2;
  if (!Number.isFinite(now) || options.deadlineAt <= now || !Number.isSafeInteger(turnTimeoutMs) || turnTimeoutMs < 1 ||
      turnTimeoutMs > 120_000 || !Number.isSafeInteger(killGraceMs) || killGraceMs < 1 || killGraceMs > 10_000) {
    throw new Error("capture_protocol_failed");
  }
}

function isOpenDuplexChild(value: unknown): value is ChildProcessWithoutNullStreams {
  if (!value || typeof value !== "object") return false;
  try {
    const child = value as ChildProcessWithoutNullStreams;
    const stdin = child.stdin;
    const stdout = child.stdout;
    const stderr = child.stderr;
    return typeof child.on === "function" && typeof child.once === "function" && typeof child.kill === "function" &&
      typeof stdin?.write === "function" && typeof stdin?.end === "function" && stdin.writable === true && stdin.writableEnded === false &&
      stdout?.readable === true && typeof stdout.on === "function" && typeof stdout.once === "function" &&
      typeof stdout.pause === "function" && typeof stdout.resume === "function" &&
      stderr?.readable === true && typeof stderr.on === "function" && typeof stderr.once === "function";
  } catch { return false; }
}
