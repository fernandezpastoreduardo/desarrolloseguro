import { EventEmitter } from "node:events";
import { PassThrough, Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  createPublicAuditCaptureDockerExecutorBridgeV2,
  type PublicAuditCaptureDockerExecutorBridgeOptionsV2,
} from "./public-audit-capture-docker-executor-bridge-v2.js";
import {
  adoptPublicAuditCaptureDuplexChildV2,
  type PublicAuditCaptureDuplexProcessV2,
} from "./public-audit-capture-duplex-process-v2.js";
import {
  encodePublicAuditCaptureFrameV2,
  type PublicAuditCaptureFrameAttributionV2,
  type PublicAuditCaptureFrameHeaderV2,
  type PublicAuditCaptureFrameV2,
} from "./public-audit-capture-frame-codec-v2.js";

const IDENTITY = {
  analysisId: "11111111-1111-4111-8111-111111111111",
  runId: "22222222-2222-4222-8222-222222222222",
  requestId: "33333333-3333-4333-8333-333333333333",
} as const;
const CHECKPOINTS: readonly PublicAuditCaptureFrameAttributionV2[] = [
  { branch: "reject", phase: "before_consent", checkpoint: "initial" },
  { branch: "reject", phase: "rejected", checkpoint: "after_action" },
];
const SOURCES = [
  "network", "dns", "tls", "headers", "navigation", "payload", "cookie", "storage", "websocket", "beacon",
  "iframe", "deferred_script", "form", "consent",
] as const;

describe("public audit Docker executor bridge V2", () => {
  it("reuses one already attached child and sends start only after runtime verification", async () => {
    const child = new DuplexFakeChild();
    const controller = new AbortController();
    const bridge = createPublicAuditCaptureDockerExecutorBridgeV2({
      identity: IDENTITY,
      requestedHostname: "example.org",
      targetUrl: "https://example.org/",
      deadlineAt: 50_000,
      proxyUrl: "http://public-capture-proxy:3128",
      profileVersion: "public-audit-v1",
      branch: "reject",
      signal: controller.signal,
      reserveBytes: () => undefined,
      process: { dockerBinary: "/usr/bin/docker", dockerSocketPath: "/var/run/docker.sock", args: [] },
      now: () => 10,
      openProcess: (authorizeHeader) => adoptPublicAuditCaptureDuplexChildV2(child as never, {
        deadlineAt: 50_000, now: () => 10, authorizeHeader, signal: controller.signal,
      }),
    });

    await bridge.attach();
    expect(child.writes).toEqual([]);
    await bridge.verifyRuntimeTopology(async () => true);
    expect(child.writes).toEqual([]);
    child.respondToStart = true;
    await bridge.start();
    expect(child.writes).toHaveLength(1);
    await bridge.abort();
    expect(child.kills).toEqual(["SIGTERM"]);
  });

  it("does not write start to an already attached child when runtime verification fails", async () => {
    const child = new DuplexFakeChild();
    const controller = new AbortController();
    const bridge = createPublicAuditCaptureDockerExecutorBridgeV2({
      identity: IDENTITY,
      requestedHostname: "example.org",
      targetUrl: "https://example.org/",
      deadlineAt: 50_000,
      proxyUrl: "http://public-capture-proxy:3128",
      profileVersion: "public-audit-v1",
      branch: "reject",
      signal: controller.signal,
      reserveBytes: () => undefined,
      process: { dockerBinary: "/usr/bin/docker", dockerSocketPath: "/var/run/docker.sock", args: [] },
      now: () => 10,
      openProcess: (authorizeHeader) => adoptPublicAuditCaptureDuplexChildV2(child as never, {
        deadlineAt: 50_000, now: () => 10, authorizeHeader, signal: controller.signal,
      }),
    });

    await bridge.attach();
    await expect(bridge.verifyRuntimeTopology(async () => false)).rejects.toThrow("capture_protocol_failed");
    expect(child.writes).toEqual([]);
    expect(child.kills).toEqual(["SIGTERM"]);
  });

  it("keeps the executor attached but idle until runtime topology has been inspected", async () => {
    const process = new FakeProcess();
    const bridge = createBridge(process);
    const stages: string[] = [];
    await bridge.attach();
    stages.push("attached");

    expect(process.sent).toEqual([]);
    await bridge.verifyRuntimeTopology(async () => true);
    stages.push("runtime_inspected");
    expect(process.sent).toEqual([]);

    await bridge.start();
    stages.push("started");
    expect(stages).toEqual(["attached", "runtime_inspected", "started"]);
    expect(process.sent.map(({ kind }) => kind)).toEqual(["start"]);
  });

  it("does not open a process or send start when start is called before attach", async () => {
    const process = new FakeProcess();
    const bridge = createBridge(process);

    await expect(bridge.start()).rejects.toThrow("capture_protocol_failed");
    expect(process.authorizeHeader).toBeNull();
    expect(process.sent).toEqual([]);
  });

  it("does not send start after attach until the runtime inspection receipt is recorded", async () => {
    const process = new FakeProcess();
    const bridge = createBridge(process);
    await bridge.attach();

    await expect(bridge.start()).rejects.toThrow("capture_protocol_failed");

    expect(process.sent).toEqual([]);
    expect(process.terminated).toBe(false);
  });

  it("terminates without protocol bytes when runtime topology inspection rejects", async () => {
    const process = new FakeProcess();
    const bridge = createBridge(process);
    await bridge.attach();

    await expect(bridge.verifyRuntimeTopology(async () => false)).rejects.toThrow("capture_protocol_failed");

    expect(process.sent).toEqual([]);
    expect(process.terminated).toBe(true);
    await expect(bridge.start()).rejects.toThrow("capture_protocol_failed");
  });

  it("terminates an attached but unstarted process on abort without sending protocol bytes", async () => {
    const process = new FakeProcess();
    const bridge = createBridge(process);
    await bridge.attach();

    await bridge.abort();

    expect(process.terminated).toBe(true);
    expect(process.sent).toEqual([]);
    await expect(bridge.start()).rejects.toThrow("capture_protocol_failed");
  });

  it("rejects a second attach without opening another Docker process", async () => {
    const process = new FakeProcess();
    const bridge = createBridge(process);
    await bridge.attach();

    await expect(bridge.attach()).rejects.toThrow("capture_protocol_failed");
    expect(process.authorizeHeader).not.toBeNull();
    expect(process.sent).toEqual([]);
  });

  it("drives start, ordered checkpoints, close, and terminal cleanup through the real host state machine", async () => {
    const process = new FakeProcess();
    const bridge = createBridge(process);
    await bridge.attach();
    await bridge.verifyRuntimeTopology(async () => true);
    await bridge.start();

    await bridge.captureCheckpoint(0);
    const event = await bridge.receiveNext();
    expect(event).toMatchObject({ kind: "checkpoint_complete", checkpoint: { checkpointIndex: 0, status: "incomplete" } });
    let cleanupConfirmedAfterExit = false;
    await bridge.close(async () => {
      cleanupConfirmedAfterExit = process.closed;
      return true;
    });
    expect(process.sent.map(({ kind }) => kind)).toEqual([
      "start", "capture_checkpoint", "close",
    ]);
    expect(process.closed).toBe(true);
    expect(cleanupConfirmedAfterExit).toBe(true);
    expect(bridge.checkpointOutcomes()).toHaveLength(1);
  });

  it("reserves incoming bytes before decode and again before host JSON parsing, then hides ledger-control frames", async () => {
    const process = new FakeProcess();
    process.respondToCheckpoint = (checkpointIndex) => {
      const attribution = CHECKPOINTS[checkpointIndex]!;
      if (checkpointIndex === 0) {
        process.queue.push(
          frame("budget_reserve", 2, attribution, { byteLength: 2, purpose: "captured_evidence" }),
          frame("checkpoint_fact", 3, attribution, { source: "network", factSequence: 1 }, Buffer.from("{}")),
          frame("checkpoint_complete", 4, attribution, {
            status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts({ network: 1 }),
            sourceCoverage: sourceCoverage({ network: { status: "complete", causeCode: null } }),
          }),
        );
      } else {
        process.queue.push(frame("checkpoint_complete", 5, attribution, {
          status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
          sourceCoverage: sourceCoverage(),
        }));
      }
    };
    const reserves: number[] = [];
    const bridge = createBridge(process, { reserveBytes: (byteLength) => reserves.push(byteLength) });
    await bridge.attach();
    await bridge.verifyRuntimeTopology(async () => true);
    await bridge.start();
    await bridge.captureCheckpoint(0);

    await expect(bridge.receiveNext()).resolves.toMatchObject({ kind: "checkpoint_fact", frame: { kind: "checkpoint_fact" } });
    await expect(bridge.receiveNext()).resolves.toMatchObject({
      kind: "checkpoint_complete", checkpoint: { status: "incomplete", acceptedCounts: { network: 1 } },
    });
    expect(reserves).toEqual([2, 2, 2]);
    expect(process.sent.map(({ kind }) => kind)).toEqual(["start", "capture_checkpoint", "budget_grant"]);
    expect(process.sent.at(-1)?.metadata).toMatchObject({ requestSequence: 2, decision: "granted" });
  });

  it("uses the decoder's actual header byte count and binds one admission to one exact frame", async () => {
    const process = new FakeProcess();
    process.actualHeaderBytes = 2_013;
    process.respondToCheckpoint = (checkpointIndex) => {
      process.queue.push(frame("checkpoint_complete", 2, CHECKPOINTS[checkpointIndex]!, {
        status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
        sourceCoverage: sourceCoverage(),
      }));
    };
    const bridge = createBridge(process);
    await bridge.attach();
    await bridge.verifyRuntimeTopology(async () => true);
    await bridge.start();
    await bridge.captureCheckpoint(0);
    await bridge.receiveNext();
    expect(process.authorizedBytes).toContain(2_013);
  });

  it("projects consent_action_result as a payload-free event before checkpoint completion", async () => {
    const process = new FakeProcess();
    const promptId = "44444444-4444-4444-8444-444444444444";
    process.respondToCheckpoint = () => {
      const payload = consentPromptPayload();
      process.queue.push(
        frame("budget_reserve", 2, CHECKPOINTS[0]!, { byteLength: payload.byteLength, purpose: "captured_evidence" }),
        frame("consent_prompt", 3, CHECKPOINTS[0]!, {
          promptId, requiredIntent: "reject_all", width: 320, height: 180, controlCount: 1, imageAvailable: false,
        }, payload),
      );
    };
    const reservedBytes: number[] = [];
    const bridge = createBridge(process, { reserveBytes: (byteLength) => reservedBytes.push(byteLength) });
    await bridge.attach();
    await bridge.verifyRuntimeTopology(async () => true);
    await bridge.start();
    await bridge.captureCheckpoint(0);
    const prompt = await bridge.receiveNext();
    expect(prompt).toMatchObject({ kind: "consent_prompt", prompt: { promptId } });
    await bridge.decideConsent({
      promptId, bannerStatus: "not_found", intent: "none", certainty: "uncertain", controlRef: null,
    });
    await expect(bridge.receiveNext()).resolves.toEqual({ kind: "consent_action_result", result: {
      promptId, requiredIntent: "reject_all", outcome: "not_applied", causeCode: "consent_decision_unconfirmed",
    } });
    await expect(bridge.receiveNext()).resolves.toMatchObject({ kind: "checkpoint_complete", checkpoint: { checkpointIndex: 0 } });
    expect(reservedBytes).toHaveLength(3);
    expect(new Set(reservedBytes).size).toBe(1);
  });

  it("maps ledger exhaustion to a stable budget error and terminates without retaining a fact", async () => {
    const process = new FakeProcess();
    process.respondToCheckpoint = (checkpointIndex) => {
      process.queue.push(frame("budget_reserve", 2, CHECKPOINTS[checkpointIndex]!, {
        byteLength: 8, purpose: "captured_evidence",
      }));
    };
    const bridge = createBridge(process, { reserveBytes: () => { throw new Error("private ledger detail"); } });
    await bridge.attach();
    await bridge.verifyRuntimeTopology(async () => true);
    await bridge.start();
    await bridge.captureCheckpoint(0);
    await expect(bridge.receiveNext()).rejects.toThrow("capture_budget_exceeded");
    expect(process.sent.at(-1)?.metadata).toMatchObject({ decision: "rejected", causeCode: "capture_budget_exceeded" });
    expect(process.terminated).toBe(true);
  });

  it("does not report success when the caller has not confirmed runtime cleanup", async () => {
    const process = new FakeProcess();
    const bridge = createBridge(process);
    await bridge.attach();
    await bridge.verifyRuntimeTopology(async () => true);
    await bridge.start();
    await bridge.captureCheckpoint(0);
    await bridge.receiveNext();
    await expect(bridge.close(async () => false)).rejects.toThrow("capture_cleanup_failed");
  });

  it("preserves a stable timeout code when a frame write reaches its deadline", async () => {
    const process = new FakeProcess();
    const bridge = createBridge(process);
    await bridge.attach();
    await bridge.verifyRuntimeTopology(async () => true);
    await bridge.start();
    process.writeFailureCode = "capture_timeout";
    await expect(bridge.captureCheckpoint(0)).rejects.toThrow("capture_timeout");
  });

  it("preserves a stable timeout code when the executor does not return the next frame", async () => {
    const process = new FakeProcess();
    const bridge = createBridge(process);
    await bridge.attach();
    await bridge.verifyRuntimeTopology(async () => true);
    await bridge.start();
    await bridge.captureCheckpoint(0);
    process.readFailureCode = "capture_timeout";
    await expect(bridge.receiveNext()).rejects.toThrow("capture_timeout");
  });
});

function createBridge(
  process: FakeProcess,
  overrides: Partial<Pick<PublicAuditCaptureDockerExecutorBridgeOptionsV2, "reserveBytes" | "transportBudget">> = {},
) {
  return createPublicAuditCaptureDockerExecutorBridgeV2({
    identity: IDENTITY,
    requestedHostname: "example.org",
    targetUrl: "https://example.org/",
    deadlineAt: 50_000,
    proxyUrl: "http://public-capture-proxy:3128",
    profileVersion: "public-audit-v1",
    branch: "reject",
    signal: new AbortController().signal,
    reserveBytes: () => undefined,
    process: { dockerBinary: "/usr/bin/docker", dockerSocketPath: "/var/run/docker.sock", args: [] },
    now: () => 10,
    openProcess: (authorizeHeader) => process.open(authorizeHeader),
    ...overrides,
  });
}

class FakeProcess implements PublicAuditCaptureDuplexProcessV2 {
  sent: PublicAuditCaptureFrameV2[] = [];
  queue: PublicAuditCaptureFrameV2[] = [];
  authorizeHeader: ((header: PublicAuditCaptureFrameHeaderV2, encodedHeaderBytes: number) => boolean) | null = null;
  authorizedBytes: number[] = [];
  actualHeaderBytes = 1_000;
  incomingSequence = 0;
  writeFailureCode: "capture_timeout" | "capture_protocol_failed" | null = null;
  readFailureCode: "capture_timeout" | "capture_protocol_failed" | null = null;
  closed = false;
  terminated = false;
  respondToCheckpoint: (checkpointIndex: number) => void = (checkpointIndex) => {
    this.queue.push(frame("checkpoint_complete", this.incomingSequence + 1, CHECKPOINTS[checkpointIndex]!, {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
      sourceCoverage: sourceCoverage(),
    }));
  };

  async open(authorizeHeader: (header: PublicAuditCaptureFrameHeaderV2, encodedHeaderBytes: number) => boolean) {
    this.authorizeHeader = authorizeHeader;
    return this;
  }

  async sendFrame(value: PublicAuditCaptureFrameV2): Promise<void> {
    if (this.writeFailureCode) throw new Error(this.writeFailureCode);
    this.sent.push(value);
    if (value.kind === "start") this.queue.push(frame("ready", this.incomingSequence + 1));
    if (value.kind === "capture_checkpoint") this.respondToCheckpoint(Number(value.metadata.checkpointIndex));
    if (value.kind === "consent_decision") {
      const attribution = CHECKPOINTS[0]!;
      this.queue.push(
        frame("consent_action_result", this.incomingSequence + 1, attribution, {
          promptId: String(value.metadata.promptId), requiredIntent: "reject_all",
          outcome: "not_applied", causeCode: "consent_decision_unconfirmed",
        }),
        frame("checkpoint_complete", this.incomingSequence + 2, attribution, {
          status: "incomplete", causeCode: "consent_decision_unconfirmed",
          counts: sourceCounts({ consent: 1 }),
          sourceCoverage: sourceCoverage({ consent: { status: "incomplete", causeCode: "consent_decision_unconfirmed" } }),
        }),
      );
    }
    if (value.kind === "close") this.queue.push(frame("closed", this.incomingSequence + 1));
  }

  async receiveFrame(): Promise<PublicAuditCaptureFrameV2 | null> {
    if (this.readFailureCode) throw new Error(this.readFailureCode);
    const next = this.queue.shift();
    if (!next || !this.authorizeHeader) return null;
    const wire = encodePublicAuditCaptureFrameV2(next);
    const compactLength = wire.readUInt32BE(0);
    const actualBytes = this.actualHeaderBytes === 1_000 ? compactLength : this.actualHeaderBytes;
    const headerText = wire.subarray(4, 4 + compactLength).toString("utf8");
    const paddedHeader = Buffer.from(headerText + " ".repeat(Math.max(0, actualBytes - compactLength)), "utf8");
    const paddedPrefix = Buffer.alloc(4);
    paddedPrefix.writeUInt32BE(paddedHeader.byteLength);
    const paddedWire = Buffer.concat([paddedPrefix, paddedHeader, wire.subarray(4 + compactLength)]);
    expect(paddedWire.readUInt32BE(0)).toBe(actualBytes);
    this.authorizedBytes.push(actualBytes);
    if (!this.authorizeHeader(headerOf(next), actualBytes)) throw new Error("capture_protocol_failed");
    this.incomingSequence = next.sequence;
    return next;
  }

  async close() {
    this.closed = true;
    return { exitCode: 0, signal: null, eofAtFrameBoundary: true as const };
  }

  async terminate(): Promise<void> { this.terminated = true; }
}

class DuplexFakeChild extends EventEmitter {
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  readonly writes: Buffer[] = [];
  readonly stdin = new Writable({
    write: (chunk: Buffer, _encoding, callback) => {
      this.writes.push(Buffer.from(chunk));
      if (this.respondToStart && chunk.byteLength >= 4) {
        const headerLength = chunk.readUInt32BE(0);
        const headerEnd = 4 + headerLength;
        if (headerEnd <= chunk.byteLength && JSON.parse(chunk.subarray(4, headerEnd).toString("utf8")).kind === "start") {
          setImmediate(() => this.stdout.write(encodePublicAuditCaptureFrameV2(frame("ready", 1))));
        }
      }
      callback();
    },
  });
  readonly kills: string[] = [];
  respondToStart = false;

  kill(signal: NodeJS.Signals = "SIGTERM"): boolean {
    this.kills.push(signal);
    this.stdout.end();
    this.stderr.end();
    setImmediate(() => this.emit("close", 0, signal));
    return true;
  }
}

function frame(
  kind: PublicAuditCaptureFrameV2["kind"],
  sequence: number,
  attribution: PublicAuditCaptureFrameAttributionV2 | null = null,
  metadata: Record<string, unknown> = {},
  payload: Uint8Array = new Uint8Array(),
): PublicAuditCaptureFrameV2 {
  return {
    protocolVersion: 2, kind, sequence, payloadBytes: payload.byteLength, identity: IDENTITY,
    attribution, metadata, payload,
  };
}

function sourceCounts(overrides: Partial<Record<(typeof SOURCES)[number], number>> = {}): Record<(typeof SOURCES)[number], number> {
  return Object.fromEntries(SOURCES.map((source) => [source, overrides[source] ?? 0])) as Record<(typeof SOURCES)[number], number>;
}

function sourceCoverage(
  overrides: Partial<Record<(typeof SOURCES)[number], { status: "complete" | "incomplete"; causeCode: string | null }>> = {},
): Record<(typeof SOURCES)[number], { status: "complete" | "incomplete"; causeCode: string | null }> {
  const unsupportedSources = [
    "dns", "payload", "cookie", "storage", "websocket", "beacon", "iframe", "deferred_script", "form", "consent",
  ];
  return Object.fromEntries(SOURCES.map((source) => [source,
    overrides[source] ?? (unsupportedSources.includes(source)
      ? { status: "incomplete", causeCode: "capture_observation_incomplete" }
      : { status: "complete", causeCode: null }),
  ])) as Record<(typeof SOURCES)[number], { status: "complete" | "incomplete"; causeCode: string | null }>;
}

function consentPromptPayload(): Buffer {
  return Buffer.from(JSON.stringify({ schemaVersion: "public-audit-consent-prompt-v1", controls: [{
    controlRef: "r1", role: "button", name: "Reject all", visible: true, enabled: true,
  }] }), "utf8");
}

function headerOf(input: PublicAuditCaptureFrameV2): PublicAuditCaptureFrameHeaderV2 {
  return {
    protocolVersion: input.protocolVersion,
    kind: input.kind,
    sequence: input.sequence,
    payloadBytes: input.payloadBytes,
    identity: input.identity,
    attribution: input.attribution,
    metadata: input.metadata,
  };
}
