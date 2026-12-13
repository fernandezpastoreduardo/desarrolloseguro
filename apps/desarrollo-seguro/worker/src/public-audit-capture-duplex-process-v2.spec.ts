import { EventEmitter } from "node:events";
import { PassThrough, Writable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { dockerCommandArguments } from "./runtime-container-arguments.js";
import {
  adoptPublicAuditCaptureDuplexChildV2,
  openPublicAuditCaptureDuplexProcessV2,
  type PublicAuditCaptureDuplexSpawnV2,
} from "./public-audit-capture-duplex-process-v2.js";
import { encodePublicAuditCaptureFrameV2, type PublicAuditCaptureFrameV2 } from "./public-audit-capture-frame-codec-v2.js";

const TARGET = {
  dockerBinary: "/usr/bin/docker",
  dockerSocketPath: "/var/run/docker.sock",
  args: ["exec", "-i", "container-name", "node", "entrypoint.js"],
  deadlineAt: 50_000,
  now: () => 10,
  authorizeHeader: vi.fn(() => true),
};
const ATTRIBUTION = { branch: "reject", phase: "before_consent", checkpoint: "initial" } as const;

class FakeChild extends EventEmitter {
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  readonly writes: Buffer[] = [];
  readonly stdin = new Writable({
    highWaterMark: 1,
    write: (chunk: Buffer, _encoding, callback) => {
      this.writes.push(Buffer.from(chunk));
      setTimeout(() => callback(this.writeError ?? undefined), 5);
    },
  });
  readonly kills: string[] = [];
  exitCode: number | null = null;
  writeError: Error | null = null;
  autoExitOnStdinEnd = false;

  constructor() {
    super();
    this.stdin.on("finish", () => {
      if (this.autoExitOnStdinEnd) this.finish(0);
    });
  }

  kill(signal: NodeJS.Signals = "SIGTERM"): boolean {
    this.kills.push(signal);
    this.exitCode = signal === "SIGKILL" ? null : 0;
    this.stdout.end();
    this.stderr.end();
    setImmediate(() => this.emit("close", this.exitCode, signal));
    return true;
  }

  finish(exitCode = 0): void {
    this.exitCode = exitCode;
    this.stdout.end();
    this.stderr.end();
    setImmediate(() => this.emit("close", exitCode, null));
  }
}

function open(child: FakeChild, overrides: Record<string, unknown> = {}) {
  const spawnProcess = vi.fn(() => child) as unknown as PublicAuditCaptureDuplexSpawnV2;
  return openPublicAuditCaptureDuplexProcessV2({
    ...TARGET,
    spawnProcess,
    ...overrides,
  } as Parameters<typeof openPublicAuditCaptureDuplexProcessV2>[0]).then((process) => ({ process, spawnProcess }));
}

describe("public audit capture binary Docker duplex V2", () => {
  it("wraps the already attached child without spawning another Docker process", async () => {
    const child = new FakeChild();
    const authorizeHeader = vi.fn(() => true);
    const process = await adoptPublicAuditCaptureDuplexChildV2(
      child as never,
      { deadlineAt: TARGET.deadlineAt, now: TARGET.now, authorizeHeader },
    );
    const outgoing = validFrame("start", 1, {
      requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: TARGET.deadlineAt,
      proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1", branch: "reject",
    });
    await process.sendFrame(outgoing);
    expect(Buffer.concat(child.writes)).toEqual(encodePublicAuditCaptureFrameV2(outgoing));

    const incoming = validFrame("ready", 2);
    const receiving = process.receiveFrame();
    child.stdout.write(encodePublicAuditCaptureFrameV2(incoming));
    await expect(receiving).resolves.toMatchObject({ kind: "ready", sequence: 2 });
    expect(authorizeHeader).toHaveBeenCalledOnce();
    expect(child.kills).toEqual([]);
    await process.terminate();
    expect(child.kills).toEqual(["SIGTERM"]);
  });

  it("rejects a closed protocol stdin without attaching listeners or killing the child", async () => {
    const child = new FakeChild();
    child.stdin.end();
    await expect(adoptPublicAuditCaptureDuplexChildV2(child as never, {
      deadlineAt: TARGET.deadlineAt, now: TARGET.now, authorizeHeader: () => true,
    })).rejects.toThrow("capture_protocol_failed");
    expect(child.kills).toEqual([]);
    expect(child.stdout.listenerCount("data")).toBe(0);
  });

  it("aborts a stalled read on the already attached child and reduces the error", async () => {
    const child = new FakeChild();
    const controller = new AbortController();
    const process = await adoptPublicAuditCaptureDuplexChildV2(child as never, {
      deadlineAt: TARGET.deadlineAt, now: TARGET.now, authorizeHeader: () => true, signal: controller.signal,
    });
    const received = process.receiveFrame();
    controller.abort();
    await expect(received).rejects.toThrow("capture_cancelled");
    expect(child.kills).toEqual(["SIGTERM"]);
  });

  it("rejects invalid child streams without attaching listeners or killing the process", async () => {
    const child = new FakeChild();
    const stdout = child.stdout;
    (child as unknown as { stdout: unknown }).stdout = {};
    await expect(adoptPublicAuditCaptureDuplexChildV2(child as never, {
      deadlineAt: TARGET.deadlineAt, now: TARGET.now, authorizeHeader: () => true,
    })).rejects.toThrow("capture_protocol_failed");
    expect(child.kills).toEqual([]);
    expect(stdout.listenerCount("data")).toBe(0);
  });

  it("spawns the configured binary with argv and keeps separate binary pipes", async () => {
    const child = new FakeChild();
    const { process, spawnProcess } = await open(child);
    expect(spawnProcess).toHaveBeenCalledWith(TARGET.dockerBinary,
      dockerCommandArguments(TARGET.dockerSocketPath, TARGET.args), { stdio: ["pipe", "pipe", "pipe"] });
    const frame = validFrame("ready", 1);
    await process.sendFrame(frame);
    expect(Buffer.concat(child.writes)).toEqual(encodePublicAuditCaptureFrameV2(frame));
    await process.terminate();
  });

  it("decodes fragmented binary frames and authorizes before returning payload", async () => {
    const child = new FakeChild();
    const authorizeHeader = vi.fn(() => true);
    const { process } = await open(child, { authorizeHeader });
    const frame = validFrame("checkpoint_fact", 1, { source: "network", factSequence: 1 }, Buffer.from("{}"), ATTRIBUTION);
    const wire = encodePublicAuditCaptureFrameV2(frame);
    const received = process.receiveFrame();
    for (let offset = 0; offset < wire.byteLength; offset += 1) {
      child.stdout.write(wire.subarray(offset, offset + 1));
    }
    await expect(received).resolves.toMatchObject({ kind: "checkpoint_fact", payload: Buffer.from("{}") });
    expect(authorizeHeader).toHaveBeenCalledOnce();
    await process.terminate();
  });

  it("preserves a multi-frame remainder until the caller requests the next frame", async () => {
    const child = new FakeChild();
    const authorizeHeader = vi.fn(() => true);
    const { process } = await open(child, { authorizeHeader });
    const first = validFrame("ready", 1);
    const second = validFrame("ready", 2);
    child.stdout.write(Buffer.concat([encodePublicAuditCaptureFrameV2(first), encodePublicAuditCaptureFrameV2(second)]));

    await expect(process.receiveFrame()).resolves.toMatchObject({ kind: "ready", sequence: 1 });
    expect(authorizeHeader).toHaveBeenCalledOnce();
    await expect(process.receiveFrame()).resolves.toMatchObject({ kind: "ready", sequence: 2 });
    expect(authorizeHeader).toHaveBeenCalledTimes(2);
    await process.terminate();
  });

  it("rejects before delivering payload when header authorization denies it", async () => {
    const child = new FakeChild();
    const authorizeHeader = vi.fn(() => false);
    const { process } = await open(child, { authorizeHeader });
    child.stdout.write(encodePublicAuditCaptureFrameV2(validFrame(
      "checkpoint_fact", 1, { source: "network", factSequence: 1 }, Buffer.from("{}"), ATTRIBUTION,
    )));
    await expect(process.receiveFrame()).rejects.toThrow("capture_protocol_failed");
    expect(authorizeHeader).toHaveBeenCalledOnce();
    await process.terminate();
  });

  it("waits for both callback and drain under stdin backpressure", async () => {
    const child = new FakeChild();
    const { process } = await open(child);
    let completed = false;
    const sending = process.sendFrame(validFrame("start", 1, {
      requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 100,
      proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1", branch: "reject",
    }, new Uint8Array(), null)).then(() => { completed = true; });
    expect(completed).toBe(false);
    await sending;
    expect(completed).toBe(true);
    await process.terminate();
  });

  it("maps write errors to stable protocol diagnostics without exception text", async () => {
    const child = new FakeChild();
    child.writeError = new Error("secret-bearing write failure");
    const { process } = await open(child);
    const error = await process.sendFrame(validFrame("ready", 1)).catch((reason: unknown) => reason);
    expect(error).toMatchObject({ message: "capture_protocol_failed" });
    expect(String(error)).not.toContain("secret-bearing");
  });

  it("times out stalled reads and terminates the child", async () => {
    const child = new FakeChild();
    const { process } = await open(child, { turnTimeoutMs: 5 });
    await expect(process.receiveFrame()).rejects.toThrow("capture_timeout");
    expect(child.kills).toContain("SIGTERM");
    await process.terminate();
  });

  it("aborts stalled reads without exposing raw stderr or logging it", async () => {
    const child = new FakeChild();
    const controller = new AbortController();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { process } = await open(child, { signal: controller.signal });
    child.stderr.write("private raw stderr secret");
    const received = process.receiveFrame();
    controller.abort();
    await expect(received).rejects.toThrow("capture_cancelled");
    expect(consoleError).not.toHaveBeenCalled();
    await process.terminate();
    consoleError.mockRestore();
  });

  it("rejects truncation, nonzero exit, and unexpected child exit", async () => {
    const truncatedChild = new FakeChild();
    const truncated = await open(truncatedChild);
    const receiving = truncated.process.receiveFrame();
    truncatedChild.stdout.write(Buffer.from([0, 0]));
    await new Promise<void>((resolve) => setImmediate(resolve));
    truncatedChild.finish(0);
    await expect(receiving).rejects.toThrow("capture_protocol_failed");
    await truncated.process.terminate();

    const unexpectedChild = new FakeChild();
    const unexpected = await open(unexpectedChild);
    const unexpectedRead = unexpected.process.receiveFrame();
    unexpectedChild.finish(0);
    await expect(unexpectedRead).rejects.toThrow("capture_protocol_failed");
    await expect(unexpected.process.close()).rejects.toThrow("capture_protocol_failed");

    const exitChild = new FakeChild();
    const exit = await open(exitChild);
    await exit.process.sendFrame(validFrame("close", 1, {}, new Uint8Array(), null));
    const closing = exit.process.close();
    exitChild.finish(17);
    await expect(closing).rejects.toThrow("capture_protocol_failed");
  });

  it("reports clean EOF only after complete frames and a zero exit", async () => {
    const child = new FakeChild();
    const { process } = await open(child);
    const read = process.receiveFrame();
    child.stdout.write(encodePublicAuditCaptureFrameV2(validFrame("closed", 1)));
    await expect(read).resolves.toMatchObject({ kind: "closed" });
    child.autoExitOnStdinEnd = true;
    const closing = process.close();
    await expect(closing).resolves.toMatchObject({ exitCode: 0, eofAtFrameBoundary: true });
  });
});

function validFrame(
  kind: PublicAuditCaptureFrameV2["kind"],
  sequence: number,
  metadata: Record<string, unknown> = {},
  payload = new Uint8Array(),
  attribution: PublicAuditCaptureFrameV2["attribution"] = null,
): PublicAuditCaptureFrameV2 {
  return {
    protocolVersion: 2,
    kind,
    sequence,
    payloadBytes: payload.byteLength,
    identity: {
      analysisId: "123e4567-e89b-42d3-a456-426614174030",
      runId: "123e4567-e89b-42d3-a456-426614174031",
      requestId: "123e4567-e89b-42d3-a456-426614174032",
    },
    attribution,
    metadata,
    payload,
  };
}
