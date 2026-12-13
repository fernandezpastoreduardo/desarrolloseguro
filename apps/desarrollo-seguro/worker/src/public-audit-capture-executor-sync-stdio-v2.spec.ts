import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  createPublicAuditCaptureFrameDecoderV2,
  encodePublicAuditCaptureFrameV2,
  type PublicAuditCaptureFrameV2,
} from "./public-audit-capture-frame-codec-v2.js";
import { createPublicAuditCaptureExecutorSyncStdioV2 } from "./public-audit-capture-executor-sync-stdio-v2.js";

const IDENTITY = {
  analysisId: "11111111-1111-4111-8111-111111111111",
  runId: "22222222-2222-4222-8222-222222222222",
  requestId: "33333333-3333-4333-8333-333333333333",
} as const;
const ATTRIBUTION = { branch: "reject", phase: "before_consent", checkpoint: "initial" } as const;
const WORKER_ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const CHILD_FIXTURE = resolve(WORKER_ROOT, "scripts/public-audit-capture-sync-stdio-child-v2.mjs");
const children: ChildProcessWithoutNullStreams[] = [];

afterEach(() => {
  for (const child of children.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  }
});

describe("public audit executor sync stdio V2", () => {
  it("reads fragmented start and writes bounded frames with independent sequences", () => {
    const start = frame("start", 1, null, {
      requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 10_000,
      proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1", branch: "reject",
    });
    const encodedStart = encodePublicAuditCaptureFrameV2(start);
    const written: number[] = [];
    const io = createPublicAuditCaptureExecutorSyncStdioV2({
      readSync: queueReader(encodedStart, 2),
      writeSync: collectingWriter(written, 3),
    });

    expect(io.readFrame()).toEqual(start);
    io.writeFrame("ready", null, {});

    expect(decodeFrames(Buffer.from(written))).toEqual([
      frame("ready", 1, null, {}),
    ]);
  });

  it("writes a zero-payload consent action result frame", () => {
    const start = frame("start", 1, null, {
      requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 10_000,
      proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1", branch: "reject",
    });
    const written: number[] = [];
    const io = createPublicAuditCaptureExecutorSyncStdioV2({
      readSync: queueReader(encodePublicAuditCaptureFrameV2(start)),
      writeSync: collectingWriter(written, 3),
    });
    io.readFrame();
    io.writeFrame("consent_action_result", ATTRIBUTION, {
      promptId: IDENTITY.requestId, requiredIntent: "reject_all", outcome: "applied", causeCode: null,
    });

    expect(decodeFrames(Buffer.from(written))).toEqual([frame("consent_action_result", 1, ATTRIBUTION, {
      promptId: IDENTITY.requestId, requiredIntent: "reject_all", outcome: "applied", causeCode: null,
    })]);
  });

  it("rejects replayed sequence and partial EOF without reading beyond the header", () => {
    const start = frame("start", 1, null, {
      requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 10_000,
      proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1", branch: "reject",
    });
    const replay = frame("close", 1, null, {});
    const bytes = Buffer.concat([encodePublicAuditCaptureFrameV2(start), encodePublicAuditCaptureFrameV2(replay)]);
    const io = createPublicAuditCaptureExecutorSyncStdioV2({ readSync: queueReader(bytes) });

    expect(io.readFrame()).toEqual(start);
    expect(() => io.readFrame()).toThrow("capture_protocol_failed");

    const truncated = encodePublicAuditCaptureFrameV2(start).subarray(0, 7);
    const partial = createPublicAuditCaptureExecutorSyncStdioV2({ readSync: queueReader(truncated) });
    expect(() => partial.readFrame()).toThrow("capture_protocol_failed");
  });

  it("rejects a second start and an unsolicited budget grant", () => {
    const start = frame("start", 1, null, {
      requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 10_000,
      proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1", branch: "reject",
    });
    const duplicateStart = frame("start", 2, null, start.metadata);
    const withDuplicate = createPublicAuditCaptureExecutorSyncStdioV2({
      readSync: queueReader(Buffer.concat([
        encodePublicAuditCaptureFrameV2(start), encodePublicAuditCaptureFrameV2(duplicateStart),
      ])),
    });
    withDuplicate.readFrame();
    expect(() => withDuplicate.readFrame()).toThrow("capture_protocol_failed");

    const unsolicitedGrant = frame("budget_grant", 2, ATTRIBUTION, {
      requestSequence: 1, decision: "granted", causeCode: null,
    });
    const withGrant = createPublicAuditCaptureExecutorSyncStdioV2({
      readSync: queueReader(Buffer.concat([
        encodePublicAuditCaptureFrameV2(start), encodePublicAuditCaptureFrameV2(unsolicitedGrant),
      ])),
    });
    withGrant.readFrame();
    expect(() => withGrant.readFrame()).toThrow("capture_protocol_failed");
  });

  it("rejects payload bearing host commands before attempting to read their payload", () => {
    const start = frame("start", 1, null, {
      requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 10_000,
      proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1", branch: "reject",
    });
    const invalid = frame("budget_grant", 2, ATTRIBUTION, {
      requestSequence: 1, decision: "granted", causeCode: null,
    });
    const validFrame = encodePublicAuditCaptureFrameV2(invalid);
    const headerLength = validFrame.readUInt32BE(0);
    const header = JSON.parse(validFrame.subarray(4, 4 + headerLength).toString("utf8")) as Record<string, unknown>;
    header.payloadBytes = 1;
    const forgedHeader = Buffer.from(JSON.stringify(header), "utf8");
    const forged = Buffer.alloc(4 + forgedHeader.byteLength + 1);
    forged.writeUInt32BE(forgedHeader.byteLength, 0);
    forgedHeader.copy(forged, 4);
    forged[forged.byteLength - 1] = 0x78;
    const bytes = Buffer.concat([encodePublicAuditCaptureFrameV2(start), forged]);
    let position = 0;
    let bytesRead = 0;
    const readSync = (fd: number, target: Uint8Array, offset: number, length: number): number => {
      const read = queueReader(bytes.subarray(position))(fd, target, offset, length);
      position += read;
      bytesRead += read;
      return read;
    };
    const io = createPublicAuditCaptureExecutorSyncStdioV2({ readSync });
    io.readFrame();
    const before = bytesRead;

    expect(() => io.readFrame()).toThrow("capture_protocol_failed");
    expect(bytesRead - before).toBeLessThan(forged.byteLength);
  });

  it("rejects a host command kind in the executor direction", () => {
    const start = frame("start", 1, null, {
      requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 10_000,
      proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1", branch: "reject",
    });
    const invalid = frame("consent_prompt", 2, ATTRIBUTION, {
      promptId: "44444444-4444-4444-8444-444444444444", requiredIntent: "reject_all",
      width: 800, height: 600, controlCount: 0, imageAvailable: false,
    }, Buffer.from('{"schemaVersion":"public-audit-consent-prompt-v1","controls":[]}'));
    const bytes = Buffer.concat([encodePublicAuditCaptureFrameV2(start), encodePublicAuditCaptureFrameV2(invalid)]);
    const reader = queueReader(bytes);
    const io = createPublicAuditCaptureExecutorSyncStdioV2({ readSync: reader });
    io.readFrame();

    expect(() => io.readFrame()).toThrow("capture_protocol_failed");
  });

  it("writes budget_reserve and blocks until a fully correlated grant", () => {
    const start = frame("start", 1, null, {
      requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 10_000,
      proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1", branch: "reject",
    });
    const grant = frame("budget_grant", 2, ATTRIBUTION, {
      requestSequence: 1, decision: "granted", causeCode: null,
    });
    const output: number[] = [];
    const io = createPublicAuditCaptureExecutorSyncStdioV2({
      readSync: queueReader(Buffer.concat([
        encodePublicAuditCaptureFrameV2(start), encodePublicAuditCaptureFrameV2(grant),
      ]), 1),
      writeSync: collectingWriter(output, 5),
    });

    io.readFrame();
    io.reserve(64, ATTRIBUTION);

    expect(decodeFrames(Buffer.from(output))).toEqual([
      frame("budget_reserve", 1, ATTRIBUTION, { byteLength: 64, purpose: "captured_evidence" }),
    ]);
  });

  it.each([
    ["crossed sequence", { requestSequence: 2, decision: "granted", causeCode: null }, "capture_protocol_failed"],
    ["rejected reservation", { requestSequence: 1, decision: "rejected", causeCode: "capture_budget_exceeded" }, "capture_budget_exceeded"],
  ])("fails closed on a %s grant", (_label, metadata, expectedError) => {
    const start = frame("start", 1, null, {
      requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 10_000,
      proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1", branch: "reject",
    });
    const grant = frame("budget_grant", 2, ATTRIBUTION, metadata);
    const io = createPublicAuditCaptureExecutorSyncStdioV2({
      readSync: queueReader(Buffer.concat([
        encodePublicAuditCaptureFrameV2(start), encodePublicAuditCaptureFrameV2(grant),
      ])),
      writeSync: collectingWriter([], 32),
    });
    io.readFrame();

    expect(() => io.reserve(64, ATTRIBUTION)).toThrow(expectedError);
  });

  it.each([
    ["capture_timeout", "capture_timeout"],
    ["capture_budget_exceeded", "capture_budget_exceeded"],
  ])("preserves the host abort cause %s during a pending reservation", (causeCode, expectedError) => {
    const start = frame("start", 1, null, {
      requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 10_000,
      proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1", branch: "reject",
    });
    const abort = frame("abort", 2, null, { causeCode });
    const io = createPublicAuditCaptureExecutorSyncStdioV2({
      readSync: queueReader(Buffer.concat([
        encodePublicAuditCaptureFrameV2(start), encodePublicAuditCaptureFrameV2(abort),
      ])),
      writeSync: collectingWriter([], 32),
    });
    io.readFrame();

    expect(() => io.reserve(64, ATTRIBUTION)).toThrow(expectedError);
  });

  it("waits for delayed grants in a real Node child and sends payload only after both grants", async () => {
    const child = startFixture();
    const frames = observeChildFrames(child);
    sendFragmented(child, startFrame());
    expect((await frames.next("ready")).kind).toBe("ready");
    const firstReserve = await frames.next();
    expect(firstReserve.kind).toBe("budget_reserve");

    await delay(80);
    expect(frames.collected().some(({ kind }) => kind === "checkpoint_fact")).toBe(false);

    sendFragmented(child, grantFrame(2, 2));
    const secondReserve = await frames.next("second budget_reserve");
    expect(secondReserve.kind).toBe("budget_reserve");
    await delay(80);
    expect(frames.collected().some(({ kind }) => kind === "checkpoint_fact")).toBe(false);

    sendFragmented(child, grantFrame(3, 3));
    const fact = await frames.next("checkpoint_fact");
    expect(fact.kind).toBe("checkpoint_fact");
    expect(Buffer.from(fact.payload).toString("utf8")).toBe('{"ok":true}');
    child.stdin.end();
    await waitForExit(child);
  });

  it("lets parent termination break a child blocked on a grant", async () => {
    const child = startFixture();
    const frames = observeChildFrames(child);
    sendFragmented(child, startFrame());
    expect((await frames.next("ready")).kind).toBe("ready");
    expect((await frames.next()).kind).toBe("budget_reserve");

    child.kill("SIGTERM");
    const exit = await waitForExit(child);
    expect(exit.signal).toBe("SIGTERM");
    expect(frames.collected().some(({ kind }) => kind === "checkpoint_fact")).toBe(false);
  });

  it("uses fd reads only and does not attach competing async stdin readers", async () => {
    const module = await readFile(new URL("./public-audit-capture-executor-sync-stdio-v2.ts", import.meta.url), "utf8");
    expect(module).not.toMatch(/process\.stdin\.(?:on|once|resume|pipe)|for\s+await\s*\([^)]*process\.stdin/);
  });
});

function frame(
  kind: PublicAuditCaptureFrameV2["kind"], sequence: number,
  attribution: PublicAuditCaptureFrameV2["attribution"], metadata: Record<string, unknown>, payload = Buffer.alloc(0),
): PublicAuditCaptureFrameV2 {
  return {
    protocolVersion: 2, kind, sequence, payloadBytes: payload.byteLength,
    identity: IDENTITY, attribution, metadata, payload,
  };
}

function startFrame(): Buffer {
  return encodePublicAuditCaptureFrameV2(frame("start", 1, null, {
    requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 10_000,
    proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1", branch: "reject",
  }));
}

function grantFrame(sequence: number, requestSequence: number): Buffer {
  return encodePublicAuditCaptureFrameV2(frame("budget_grant", sequence, ATTRIBUTION, {
    requestSequence, decision: "granted", causeCode: null,
  }));
}

function queueReader(bytes: Uint8Array, maximumChunk = Number.MAX_SAFE_INTEGER) {
  let position = 0;
  return (_fd: number, target: Uint8Array, offset: number, length: number): number => {
    if (position >= bytes.byteLength) return 0;
    const count = Math.min(length, maximumChunk, bytes.byteLength - position);
    target.set(bytes.subarray(position, position + count), offset);
    position += count;
    return count;
  };
}

function collectingWriter(output: number[], maximumChunk: number) {
  return (_fd: number, bytes: Uint8Array, offset: number, length: number): number => {
    const count = Math.min(length, maximumChunk);
    output.push(...bytes.subarray(offset, offset + count));
    return count;
  };
}

function decodeFrames(bytes: Uint8Array): PublicAuditCaptureFrameV2[] {
  const frames: PublicAuditCaptureFrameV2[] = [];
  const decoder = createPublicAuditCaptureFrameDecoderV2({ authorize: () => true });
  let remaining = bytes;
  while (remaining.byteLength > 0) {
    const result = decoder.push(remaining);
    if (result.frame) frames.push(result.frame);
    if (result.consumedBytes === 0) throw new Error("frame_decoder_stalled");
    remaining = result.remainder;
    if (!result.frame && remaining.byteLength === 0) break;
  }
  decoder.finish();
  return frames;
}

function startFixture(): ChildProcessWithoutNullStreams {
  const child = spawn(process.execPath, [CHILD_FIXTURE], { cwd: WORKER_ROOT, stdio: ["pipe", "pipe", "pipe"] });
  children.push(child);
  return child;
}

function observeChildFrames(child: ChildProcessWithoutNullStreams) {
  let buffered = Buffer.alloc(0);
  const queue: PublicAuditCaptureFrameV2[] = [];
  const allFrames: PublicAuditCaptureFrameV2[] = [];
  let stderr = "";
  const waiters: { resolve(frame: PublicAuditCaptureFrameV2): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }[] = [];
  const decoder = createPublicAuditCaptureFrameDecoderV2({ authorize: () => true });
  child.stdout.on("data", (chunk: Buffer) => {
    buffered = Buffer.concat([buffered, chunk]);
    while (buffered.byteLength > 0) {
      try {
        const result = decoder.push(buffered);
        if (result.frame) {
          allFrames.push(result.frame);
          const waiter = waiters.shift();
          if (waiter) { clearTimeout(waiter.timer); waiter.resolve(result.frame); }
          else queue.push(result.frame);
        }
        if (result.consumedBytes === 0) break;
        buffered = Buffer.from(result.remainder);
        if (!result.frame && buffered.byteLength === 0) break;
      } catch (error) {
        for (const waiter of waiters.splice(0)) { clearTimeout(waiter.timer); waiter.reject(error as Error); }
        break;
      }
    }
  });
  child.stderr.on("data", (chunk: Buffer) => { stderr = (stderr + chunk.toString("utf8")).slice(-2_048); });
  child.once("close", () => {
    for (const waiter of waiters.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error("child_closed_before_frame"));
    }
  });
  return {
    next(label = "frame"): Promise<PublicAuditCaptureFrameV2> {
      const frame = queue.shift();
      if (frame) return Promise.resolve(frame);
      return new Promise((resolve, reject) => {
        const waiter = { resolve, reject, timer: setTimeout(() => {
          waiters.splice(waiters.indexOf(waiter), 1);
          const stderrCode = ["capture_protocol_failed", "capture_budget_exceeded", "capture_timeout", "capture_cancelled"]
            .find((code) => stderr.includes(code)) ?? (stderr.length === 0 ? "empty" : "nonempty");
          reject(new Error(`child_frame_timeout:${label}:exit=${child.exitCode}:signal=${child.signalCode}:frames=${allFrames.map(({ kind, sequence }) => `${kind}/${sequence}`).join(",")}:stderrCode=${stderrCode}`));
        }, 3_000) };
        waiters.push(waiter);
      });
    },
    collected(): readonly PublicAuditCaptureFrameV2[] { return allFrames; },
  };
}

function sendFragmented(child: ChildProcessWithoutNullStreams, bytes: Uint8Array): void {
  child.stdin.write(bytes.subarray(0, 2));
  setTimeout(() => child.stdin.write(bytes.subarray(2, Math.floor(bytes.byteLength / 2))), 5);
  setTimeout(() => child.stdin.write(bytes.subarray(Math.floor(bytes.byteLength / 2))), 10);
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function waitForExit(child: ChildProcessWithoutNullStreams): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve({ code: child.exitCode, signal: child.signalCode });
  }
  return new Promise((resolve) => child.once("close", (code, signal) => resolve({ code, signal })));
}
