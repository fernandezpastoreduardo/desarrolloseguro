import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { dockerCommandArguments } from "./runtime-container-arguments.js";

export const PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_FRAME_BYTES_V1 = 1024 * 1024;
export const PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_INPUT_BYTES_V1 = 4 * 1024;
export const PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_TOTAL_OUTPUT_BYTES_V1 = 16 * 1024 * 1024;
export const PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_FRAMES_V1 = 16;
export const PUBLIC_AUDIT_CAPTURE_DUPLEX_TOTAL_TIMEOUT_MS_V1 = 120_000;
export const PUBLIC_AUDIT_CAPTURE_DUPLEX_TURN_TIMEOUT_MS_V1 = 30_000;
const MAX_STDERR_BYTES = 4 * 1024;

type DuplexChild = ChildProcessWithoutNullStreams;
export type PublicAuditCaptureDuplexSpawnV1 = (
  command: string,
  args: string[],
  options: { stdio: ["pipe", "pipe", "pipe"] },
) => DuplexChild;

export type PublicAuditCaptureDuplexProcessOptionsV1 = {
  dockerBinary: string;
  dockerSocketPath: string;
  args: string[];
  signal?: AbortSignal;
  maxFrameBytes?: number;
  maxInputBytes?: number;
  maxTotalOutputBytes?: number;
  maxFrames?: number;
  totalTimeoutMs?: number;
  turnTimeoutMs?: number;
  onOutputBytes?: (chunkBytes: number) => void;
  spawnProcess?: PublicAuditCaptureDuplexSpawnV1;
};

export type PublicAuditCaptureDuplexProcessV1 = {
  sendLine(line: string): Promise<void>;
  receiveLine(): Promise<string>;
  close(): Promise<void>;
  terminate(): Promise<void>;
};

/** Opens one bounded Docker CLI process whose stdin/stdout stay available across turns. */
export async function openPublicAuditCaptureDuplexProcessV1(
  options: PublicAuditCaptureDuplexProcessOptionsV1,
): Promise<PublicAuditCaptureDuplexProcessV1> {
  const limits = readLimits(options);
  if (options.signal?.aborted) throw new Error("request_aborted");
  let child: DuplexChild;
  try {
    child = (options.spawnProcess ?? spawn)(options.dockerBinary,
      dockerCommandArguments(options.dockerSocketPath, options.args), { stdio: ["pipe", "pipe", "pipe"] });
  } catch {
    throw new Error("public_audit_capture_duplex_spawn_failed");
  }
  const session = new DockerDuplexSession(child, limits, options.signal, options.onOutputBytes);
  return session.start();
}

type Limits = ReturnType<typeof readLimits>;
type FrameWaiter = { resolve: (frame: string) => void; reject: (error: Error) => void; timer: NodeJS.Timeout };

function readLimits(options: PublicAuditCaptureDuplexProcessOptionsV1) {
  const values = {
    frameBytes: options.maxFrameBytes ?? PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_FRAME_BYTES_V1,
    inputBytes: options.maxInputBytes ?? PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_INPUT_BYTES_V1,
    totalOutputBytes: options.maxTotalOutputBytes ?? PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_TOTAL_OUTPUT_BYTES_V1,
    frames: options.maxFrames ?? PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_FRAMES_V1,
    totalTimeoutMs: options.totalTimeoutMs ?? PUBLIC_AUDIT_CAPTURE_DUPLEX_TOTAL_TIMEOUT_MS_V1,
    turnTimeoutMs: options.turnTimeoutMs ?? PUBLIC_AUDIT_CAPTURE_DUPLEX_TURN_TIMEOUT_MS_V1,
  };
  if (!Number.isSafeInteger(values.frameBytes) || values.frameBytes < 1 ||
      values.frameBytes > PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_FRAME_BYTES_V1 ||
      !Number.isSafeInteger(values.inputBytes) || values.inputBytes < 1 ||
      values.inputBytes > PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_INPUT_BYTES_V1 ||
      !Number.isSafeInteger(values.totalOutputBytes) || values.totalOutputBytes < 1 ||
      values.totalOutputBytes > PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_TOTAL_OUTPUT_BYTES_V1 ||
      !Number.isSafeInteger(values.frames) || values.frames < 1 || values.frames > PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_FRAMES_V1 ||
      !Number.isSafeInteger(values.totalTimeoutMs) || values.totalTimeoutMs < 1 || values.totalTimeoutMs > 300_000 ||
      !Number.isSafeInteger(values.turnTimeoutMs) || values.turnTimeoutMs < 1 || values.turnTimeoutMs > 120_000) {
    throw new Error("public_audit_capture_duplex_limits_invalid");
  }
  return values;
}

class DockerDuplexSession implements PublicAuditCaptureDuplexProcessV1 {
  private readonly child: DuplexChild;
  private readonly limits: Limits;
  private readonly signal: AbortSignal | undefined;
  private readonly onOutputBytes: ((chunkBytes: number) => void) | undefined;
  private readonly frames: string[] = [];
  private readonly closed: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
  private resolveClosed!: (value: { code: number | null; signal: NodeJS.Signals | null }) => void;
  private frameWaiter: FrameWaiter | undefined;
  private pendingBytes = Buffer.alloc(0);
  private totalOutputBytes = 0;
  private frameCount = 0;
  private stderrBytes = 0;
  private totalTimer: NodeJS.Timeout | undefined;
  private killTimer: NodeJS.Timeout | undefined;
  private failure: Error | undefined;
  private processClosed = false;
  private callerClosing = false;
  private sendInProgress = false;

  constructor(
    child: DuplexChild,
    limits: Limits,
    signal: AbortSignal | undefined,
    onOutputBytes: ((chunkBytes: number) => void) | undefined,
  ) {
    this.child = child;
    this.limits = limits;
    this.signal = signal;
    this.onOutputBytes = onOutputBytes;
    this.closed = new Promise((resolve) => { this.resolveClosed = resolve; });
  }

  start(): PublicAuditCaptureDuplexProcessV1 {
    this.child.stdout.on("data", (value: Buffer) => this.onStdout(value));
    this.child.stderr.on("data", (value: Buffer) => { this.stderrBytes = Math.min(MAX_STDERR_BYTES, this.stderrBytes + value.byteLength); });
    this.child.once("error", () => this.fail("public_audit_capture_duplex_child_failed"));
    this.child.once("close", (code: number | null, signal: NodeJS.Signals | null) => this.onClose(code, signal));
    this.signal?.addEventListener("abort", this.onAbort, { once: true });
    if (this.signal?.aborted) this.onAbort();
    this.totalTimer = setTimeout(() => this.fail("public_audit_capture_duplex_timeout"), this.limits.totalTimeoutMs);
    return this;
  }

  async sendLine(line: string): Promise<void> {
    this.throwIfFailed();
    if (this.processClosed || this.callerClosing || typeof line !== "string" || line.includes("\n") || line.includes("\r") ||
        Buffer.byteLength(line, "utf8") > this.limits.inputBytes) {
      throw new Error("public_audit_capture_duplex_input_too_large");
    }
    try { JSON.parse(line) as unknown; } catch { throw new Error("public_audit_capture_duplex_input_invalid"); }
    if (this.sendInProgress) throw new Error("public_audit_capture_duplex_write_in_progress");
    this.sendInProgress = true;
    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        let writeCompleted = false;
        let drained = false;
        const timer = setTimeout(() => finish(new Error("public_audit_capture_duplex_timeout")), this.limits.turnTimeoutMs);
        const completeWhenWritable = () => {
          if (writeCompleted && drained) finish();
        };
        const finish = (error?: Error | null) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.signal?.removeEventListener("abort", onAbort);
          this.child.stdin.removeListener("drain", onDrain);
          if (error) reject(error);
          else resolve();
        };
        const onAbort = () => finish(new Error("request_aborted"));
        const onDrain = () => {
          drained = true;
          completeWhenWritable();
        };
        this.signal?.addEventListener("abort", onAbort, { once: true });
        try {
          const writable = this.child.stdin.write(`${line}\n`, "utf8", (error?: Error | null) => {
            if (error) return finish(error);
            writeCompleted = true;
            completeWhenWritable();
          });
          drained = writable;
          if (!writable) this.child.stdin.once("drain", onDrain);
          completeWhenWritable();
        } catch {
          finish(new Error("public_audit_capture_duplex_child_failed"));
        }
      });
    } catch (error) {
      const code = error instanceof Error && error.message === "request_aborted" ? "request_aborted"
        : error instanceof Error && error.message === "public_audit_capture_duplex_timeout" ? error.message
          : "public_audit_capture_duplex_child_failed";
      this.fail(code);
      throw new Error(code, { cause: error });
    } finally {
      this.sendInProgress = false;
    }
  }

  receiveLine(): Promise<string> {
    if (this.signal?.aborted) this.fail("request_aborted");
    if (this.failure) return Promise.reject(this.failure);
    if (this.frameWaiter) return Promise.reject(new Error("public_audit_capture_duplex_read_in_progress"));
    const frame = this.frames.shift();
    if (frame !== undefined) return Promise.resolve(frame);
    if (this.processClosed) return Promise.reject(new Error("public_audit_capture_duplex_child_closed"));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.fail("public_audit_capture_duplex_timeout"), this.limits.turnTimeoutMs);
      this.frameWaiter = { resolve, reject, timer };
    });
  }

  async close(): Promise<void> {
    if (this.processClosed) return this.assertCleanClose();
    this.callerClosing = true;
    this.child.stdin.end();
    await this.closed;
    this.throwIfFailed();
    this.assertCleanClose();
  }

  async terminate(): Promise<void> {
    this.requestTermination();
    await this.closed;
    this.cleanupTimers();
  }

  private readonly onAbort = (): void => this.fail("request_aborted");

  private onStdout(chunk: Buffer): void {
    if (this.failure) return;
    try {
      this.onOutputBytes?.(chunk.byteLength);
    } catch {
      return this.fail("public_audit_capture_duplex_shared_budget_exceeded");
    }
    this.totalOutputBytes += chunk.byteLength;
    if (this.totalOutputBytes > this.limits.totalOutputBytes) return this.fail("public_audit_capture_duplex_output_too_large");
    this.pendingBytes = Buffer.concat([this.pendingBytes, chunk]);
    if (!this.pendingBytes.includes(0x0a) && this.pendingBytes.byteLength > this.limits.frameBytes) {
      return this.fail("public_audit_capture_duplex_frame_too_large");
    }
    let newline = this.pendingBytes.indexOf(0x0a);
    while (newline >= 0) {
      let raw = this.pendingBytes.subarray(0, newline);
      this.pendingBytes = this.pendingBytes.subarray(newline + 1);
      if (raw.at(-1) === 0x0d) raw = raw.subarray(0, -1);
      if (raw.byteLength === 0 || raw.byteLength > this.limits.frameBytes) return this.fail("public_audit_capture_duplex_framing_invalid");
      const line = raw.toString("utf8");
      if (!Buffer.from(line, "utf8").equals(raw)) return this.fail("public_audit_capture_duplex_framing_invalid");
      try { JSON.parse(line) as unknown; } catch { return this.fail("public_audit_capture_duplex_framing_invalid"); }
      this.frameCount += 1;
      if (this.frameCount > this.limits.frames) return this.fail("public_audit_capture_duplex_frame_count_exceeded");
      this.deliver(line);
      newline = this.pendingBytes.indexOf(0x0a);
    }
    if (this.pendingBytes.byteLength > this.limits.frameBytes) this.fail("public_audit_capture_duplex_frame_too_large");
  }

  private deliver(line: string): void {
    if (this.frameWaiter) {
      const waiter = this.frameWaiter;
      this.frameWaiter = undefined;
      clearTimeout(waiter.timer);
      waiter.resolve(line);
      return;
    }
    this.frames.push(line);
  }

  private onClose(code: number | null, signal: NodeJS.Signals | null): void {
    this.processClosed = true;
    this.cleanupTimers();
    if (this.pendingBytes.byteLength > 0) this.fail("public_audit_capture_duplex_framing_invalid");
    if (!this.callerClosing && !this.failure) this.fail("public_audit_capture_duplex_child_closed");
    if (code !== 0 && this.callerClosing && !this.failure) this.fail("public_audit_capture_duplex_child_failed");
    if (this.frameWaiter && !this.failure) this.fail("public_audit_capture_duplex_child_closed");
    if (this.frameWaiter && this.failure) {
      const waiter = this.frameWaiter;
      this.frameWaiter = undefined;
      clearTimeout(waiter.timer);
      waiter.reject(this.failure);
    }
    this.resolveClosed({ code, signal });
  }

  private fail(code: string): void {
    if (this.failure) return;
    this.failure = new Error(code);
    this.cleanupTimers();
    this.requestTermination();
    const waiter = this.frameWaiter;
    this.frameWaiter = undefined;
    if (waiter) {
      clearTimeout(waiter.timer);
      waiter.reject(this.failure);
    }
  }

  private assertCleanClose(): void {
    if (this.failure) throw this.failure;
    if (this.frames.length > 0) throw new Error("public_audit_capture_duplex_unread_frames");
  }

  private throwIfFailed(): void {
    if (this.signal?.aborted) this.fail("request_aborted");
    if (this.failure) throw this.failure;
  }

  private cleanupTimers(): void {
    if (this.totalTimer) clearTimeout(this.totalTimer);
    if (this.killTimer) clearTimeout(this.killTimer);
    this.totalTimer = undefined;
    this.killTimer = undefined;
    this.signal?.removeEventListener("abort", this.onAbort);
  }

  private requestTermination(): void {
    if (this.processClosed) return;
    try { this.child.kill("SIGTERM"); } catch { /* The owning runtime still has a forced Docker cleanup path. */ }
    if (!this.killTimer) {
      this.killTimer = setTimeout(() => {
        if (!this.processClosed) {
          try { this.child.kill("SIGKILL"); } catch { /* The owning runtime still has a forced Docker cleanup path. */ }
        }
      }, 1_000);
    }
  }
}
