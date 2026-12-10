import { EventEmitter } from "node:events";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import {
  openPublicAuditCaptureDuplexProcessV1,
  PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_FRAME_BYTES_V1,
  type PublicAuditCaptureDuplexSpawnV1,
} from "./public-audit-capture-duplex-process-v1.js";

describe("public audit capture duplex process v1", () => {
  it("keeps one Docker process open for ordered, bounded JSONL turns", async () => {
    const child = new FakeChild();
    const spawn = vi.fn(() => child.asChild()) as unknown as PublicAuditCaptureDuplexSpawnV1;
    const session = await openPublicAuditCaptureDuplexProcessV1({
      dockerBinary: "/usr/bin/docker", dockerSocketPath: "/run/docker.sock", args: ["run", "--interactive", "image"],
      spawnProcess: spawn,
    });
    const response = session.receiveLine();
    child.writeOutput('{"kind":"capture","content":"first ');
    child.writeOutput('frame"}\n');
    await expect(response).resolves.toBe('{"kind":"capture","content":"first frame"}');
    await session.sendLine('{"kind":"continue"}');
    expect(child.stdinText()).toBe('{"kind":"continue"}\n');
    child.writeOutput('{"kind":"result"}\n');
    await expect(session.receiveLine()).resolves.toBe('{"kind":"result"}');
    const closed = session.close();
    child.finish(0);
    await expect(closed).resolves.toBeUndefined();
    expect(spawn).toHaveBeenCalledWith("/usr/bin/docker", ["--host", "unix:///run/docker.sock", "run", "--interactive", "image"], { stdio: ["pipe", "pipe", "pipe"] });
  });

  it("rejects concurrent reads and refuses frames beyond per-frame limits", async () => {
    const child = new FakeChild();
    const session = await openPublicAuditCaptureDuplexProcessV1({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], maxFrameBytes: 16,
      spawnProcess: (() => child.asChild()) as unknown as PublicAuditCaptureDuplexSpawnV1,
    });
    const pending = session.receiveLine();
    await expect(session.receiveLine()).rejects.toThrow("public_audit_capture_duplex_read_in_progress");
    child.writeOutput("x".repeat(17));
    await expect(pending).rejects.toThrow("public_audit_capture_duplex_frame_too_large");
    expect(child.killSignals).toEqual(["SIGTERM"]);
  });

  it("enforces bounded outbound and aggregate byte budgets without echoing content", async () => {
    const child = new FakeChild();
    const session = await openPublicAuditCaptureDuplexProcessV1({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], maxInputBytes: 8,
      maxTotalOutputBytes: 16, spawnProcess: (() => child.asChild()) as unknown as PublicAuditCaptureDuplexSpawnV1,
    });
    await expect(session.sendLine('{"long":true}')).rejects.toThrow("public_audit_capture_duplex_input_too_large");
    const pending = session.receiveLine();
    child.writeOutput("12345678901234567");
    await expect(pending).rejects.toThrow("public_audit_capture_duplex_output_too_large");
    expect(child.killSignals).toEqual(["SIGTERM"]);
  });

  it("charges each stdout chunk before retaining it and aborts if the shared budget hook throws", async () => {
    const child = new FakeChild();
    const chargedChunks: number[] = [];
    const session = await openPublicAuditCaptureDuplexProcessV1({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"],
      onOutputBytes: (chunkBytes) => chargedChunks.push(chunkBytes),
      spawnProcess: (() => child.asChild()) as unknown as PublicAuditCaptureDuplexSpawnV1,
    });
    const pending = session.receiveLine();
    const firstChunk = '{"kind":';
    const secondChunk = '"snapshot"}\n';
    child.writeOutput(firstChunk);
    expect(chargedChunks).toEqual([Buffer.byteLength(firstChunk)]);
    child.writeOutput(secondChunk);
    await expect(pending).resolves.toBe('{"kind":"snapshot"}');
    expect(chargedChunks).toEqual([Buffer.byteLength(firstChunk), Buffer.byteLength(secondChunk)]);
    await session.terminate();

    const limitedChild = new FakeChild();
    const limitedSession = await openPublicAuditCaptureDuplexProcessV1({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"],
      onOutputBytes: () => { throw new Error("private budget detail"); },
      spawnProcess: (() => limitedChild.asChild()) as unknown as PublicAuditCaptureDuplexSpawnV1,
    });
    const rejected = limitedSession.receiveLine();
    limitedChild.writeOutput('{"kind":"snapshot"}\n');

    await expect(rejected).rejects.toThrow("public_audit_capture_duplex_shared_budget_exceeded");
    expect(limitedChild.killSignals).toEqual(["SIGTERM"]);
  });

  it("terminates on abort, timeout, malformed framing, and premature child exit", async () => {
    const abortedChild = new FakeChild();
    const abort = new AbortController();
    const aborted = await openPublicAuditCaptureDuplexProcessV1({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], signal: abort.signal,
      spawnProcess: (() => abortedChild.asChild()) as unknown as PublicAuditCaptureDuplexSpawnV1,
    });
    abort.abort();
    await expect(aborted.receiveLine()).rejects.toThrow("request_aborted");
    expect(abortedChild.killSignals).toEqual(["SIGTERM"]);

    const timeoutChild = new FakeChild();
    const timeout = await openPublicAuditCaptureDuplexProcessV1({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"], turnTimeoutMs: 5,
      spawnProcess: (() => timeoutChild.asChild()) as unknown as PublicAuditCaptureDuplexSpawnV1,
    });
    await expect(timeout.receiveLine()).rejects.toThrow("public_audit_capture_duplex_timeout");
    expect(timeoutChild.killSignals).toEqual(["SIGTERM"]);

    const malformedChild = new FakeChild();
    const malformed = await openPublicAuditCaptureDuplexProcessV1({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"],
      spawnProcess: (() => malformedChild.asChild()) as unknown as PublicAuditCaptureDuplexSpawnV1,
    });
    malformedChild.writeOutput('{"kind":"ok"}\n');
    await expect(malformed.receiveLine()).resolves.toBe('{"kind":"ok"}');
    const malformedResponse = malformed.receiveLine();
    malformedChild.writeOutput("extra");
    malformedChild.finish(0);
    await expect(malformedResponse).rejects.toThrow("public_audit_capture_duplex_framing_invalid");

    const exitedChild = new FakeChild();
    const exited = await openPublicAuditCaptureDuplexProcessV1({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"],
      spawnProcess: (() => exitedChild.asChild()) as unknown as PublicAuditCaptureDuplexSpawnV1,
    });
    const afterExit = exited.receiveLine();
    exitedChild.finish(0);
    await expect(afterExit).rejects.toThrow("public_audit_capture_duplex_child_closed");
  });

  it("rejects outgoing JSON lines outside the production byte cap", async () => {
    const child = new FakeChild();
    const session = await openPublicAuditCaptureDuplexProcessV1({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"],
      spawnProcess: (() => child.asChild()) as unknown as PublicAuditCaptureDuplexSpawnV1,
    });
    await expect(session.sendLine("x".repeat(PUBLIC_AUDIT_CAPTURE_DUPLEX_MAX_FRAME_BYTES_V1 + 1)))
      .rejects.toThrow("public_audit_capture_duplex_input_too_large");
    expect(child.stdinText()).toBe("");
  });

  it("waits for stdin drain as well as the write callback", async () => {
    const child = new FakeChild();
    const session = await openPublicAuditCaptureDuplexProcessV1({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"],
      spawnProcess: (() => child.asChild()) as unknown as PublicAuditCaptureDuplexSpawnV1,
    });
    let completed = false;
    const stdin = child.stdin as unknown as {
      write: (chunk: string, encoding: string, callback: (error?: Error | null) => void) => boolean;
    };
    stdin.write = (chunk, _encoding, callback) => {
      child.recordInput(chunk);
      queueMicrotask(() => callback());
      return false;
    };
    const sending = session.sendLine('{"kind":"backpressure"}').then(() => { completed = true; });
    await Promise.resolve();
    expect(completed).toBe(false);
    child.stdin.emit("drain");
    await sending;
    expect(completed).toBe(true);
    expect(child.stdinText()).toBe('{"kind":"backpressure"}\n');
    await session.terminate();
  });

  it("escalates to SIGKILL when Docker ignores termination", async () => {
    const child = new FakeChild(true);
    const session = await openPublicAuditCaptureDuplexProcessV1({
      dockerBinary: "docker", dockerSocketPath: "/sock", args: ["run"],
      spawnProcess: (() => child.asChild()) as unknown as PublicAuditCaptureDuplexSpawnV1,
    });
    await session.terminate();
    expect(child.killSignals).toEqual(["SIGTERM", "SIGKILL"]);
  });
});

class FakeChild extends EventEmitter {
  readonly stdin = new PassThrough();
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  readonly killSignals: NodeJS.Signals[] = [];
  private readonly inputs: Buffer[] = [];
  private closed = false;

  constructor(private readonly ignoreTermination = false) {
    super();
    this.stdin.on("data", (value: Buffer) => this.inputs.push(Buffer.from(value)));
  }

  asChild(): ChildProcessWithoutNullStreams { return this as unknown as ChildProcessWithoutNullStreams; }
  recordInput(value: string): void { this.inputs.push(Buffer.from(value)); }
  stdinText(): string { return Buffer.concat(this.inputs).toString("utf8"); }
  writeOutput(value: string): void { this.stdout.write(value); }
  kill(signal: NodeJS.Signals = "SIGTERM"): boolean {
    this.killSignals.push(signal);
    if (signal !== "SIGTERM" || !this.ignoreTermination) this.finish(null);
    return true;
  }
  finish(code: number | null): void {
    if (this.closed) return;
    this.closed = true;
    this.stdout.end();
    this.stderr.end();
    this.stdin.end();
    queueMicrotask(() => this.emit("close", code, null));
  }
}
