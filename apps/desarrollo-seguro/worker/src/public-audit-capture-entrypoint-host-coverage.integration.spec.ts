import { describe, expect, it, vi } from "vitest";
import {
  createPublicAuditCaptureExecutorHostStateMachineV2,
  createPublicAuditCaptureExecutorHostTransportBudgetV2,
  type PublicAuditCaptureExecutorHostStateMachineV2,
} from "./public-audit-capture-executor-host-v2.js";
import {
  runPublicAuditCaptureExecutorEntrypointV2,
  type PublicAuditCaptureExecutorEntrypointV2Dependencies,
} from "./public-audit-capture-session-executor-entrypoint-v2.js";
import type { PublicAuditCaptureExecutorSyncStdioV2 } from "./public-audit-capture-executor-sync-stdio-v2.js";
import type {
  PublicAuditCaptureFrameAttributionV2,
  PublicAuditCaptureFrameHeaderV2,
  PublicAuditCaptureFrameIdentityV2,
  PublicAuditCaptureFrameKindV2,
  PublicAuditCaptureFrameV2,
} from "./public-audit-capture-frame-codec-v2.js";
import type { PublicAuditCaptureCheckpointResultV2 } from "./public-audit-capture-checkpoints-v2.js";
import type { PublicAuditCaptureRejectBranchRuntimeOptionsV2 } from "./public-audit-capture-reject-branch-runtime-v2.js";

const IDENTITY: PublicAuditCaptureFrameIdentityV2 = {
  analysisId: "11111111-1111-4111-8111-111111111111",
  runId: "22222222-2222-4222-8222-222222222222",
  requestId: "33333333-3333-4333-8333-333333333333",
};
const INITIAL: PublicAuditCaptureFrameAttributionV2 = {
  branch: "reject", phase: "before_consent", checkpoint: "initial",
};

describe("executor entrypoint to host checkpoint coverage contract", () => {
  it("keeps observed security headers incomplete with count zero until a headers fact DTO exists", async () => {
    const written: PublicAuditCaptureFrameV2[] = [];
    const reservations: { byteLength: number; attribution: PublicAuditCaptureFrameAttributionV2; purpose: "captured_evidence" | "sanitized_bundle" | "retry_copy" }[] = [];
    const commands: PublicAuditCaptureFrameV2[] = [];
    const host = createPublicAuditCaptureExecutorHostStateMachineV2({
      identity: IDENTITY,
      requestedHostname: "example.org",
      targetUrl: "https://example.org/",
      deadlineAt: 50_000,
      proxyUrl: "http://public-capture-proxy:3128",
      profileVersion: "public-audit-v1",
      branch: "reject",
      transportBudget: createPublicAuditCaptureExecutorHostTransportBudgetV2(IDENTITY.analysisId),
    });
    commands.push(
      host.start(),
      makeFrame("capture_checkpoint", 2, INITIAL, { checkpointIndex: 0 }),
      makeFrame("close", 3, null, {}),
    );

    const io: PublicAuditCaptureExecutorSyncStdioV2 = {
      readFrame: vi.fn(() => commands.shift() ?? null),
      writeFrame: vi.fn((kind, attribution, metadata, payload = new Uint8Array()) => {
        // The production sync stdio writer reserves payload bytes before
        // encoding/writing a frame. Mirror that contract in this fake seam.
        if (payload.byteLength > 0) {
          if (!attribution) throw new Error("payload_attribution_missing");
          io.reserve(payload.byteLength, attribution, "captured_evidence");
        }
        const frame = makeFrame(kind, written.length + 1, attribution, metadata, payload);
        written.push(frame);
        return frame;
      }),
      reserve: vi.fn((byteLength, attribution, purpose = "captured_evidence") => {
        reservations.push({ byteLength, attribution, purpose });
      }),
      get identity() { return IDENTITY; },
    };
    const browser = { page: {} as never, context: {} as never, close: vi.fn(async () => {}) };
    const createRuntime = vi.fn((options: PublicAuditCaptureRejectBranchRuntimeOptionsV2) => ({
      async runInitial() {
        await options.publishCheckpoint(0, fixtureCheckpoint());
        return { consentAction: "not_applied", consentCauseCode: "consent_decision_unconfirmed" };
      },
      async captureCheckpoint() { throw new Error("unexpected_checkpoint"); },
      async close() {},
    }) as ReturnType<typeof import("./public-audit-capture-reject-branch-runtime-v2.js").createPublicAuditCaptureRejectBranchRuntimeV2>);
    const dependencies: PublicAuditCaptureExecutorEntrypointV2Dependencies = {
      io,
      launchBrowser: vi.fn(async () => browser),
      createRuntime,
      now: () => 10,
      nowDate: () => new Date("2026-12-11T10:00:00.000Z"),
    };

    await expect(runPublicAuditCaptureExecutorEntrypointV2(dependencies)).resolves.toBe("closed");
    expect(written.some((frame) => frame.kind === "checkpoint_fact" && frame.metadata.source === "headers")).toBe(false);

    // Replay the actual entrypoint frames through the host FSM, replaying the
    // exact payload reservations observed at the sync-writer seam.
    const ready = written.find((frame) => frame.kind === "ready");
    expect(ready).toBeDefined();
    receive(host, ready!);
    host.captureCheckpoint(0);
    let executorSequence = ready!.sequence;
    for (const emitted of written.filter((frame) => frame.kind === "checkpoint_fact" || frame.kind === "checkpoint_complete" || frame.kind === "closed")) {
      if (emitted.kind === "checkpoint_fact") {
        const reservation = reservations.shift();
        expect(reservation).toMatchObject({
          byteLength: emitted.payloadBytes, attribution: emitted.attribution, purpose: "captured_evidence",
        });
        receive(host, makeFrame("budget_reserve", ++executorSequence, emitted.attribution, {
          byteLength: reservation!.byteLength, purpose: reservation!.purpose,
        }));
        host.grantBudget(true);
      }
      const replayed = { ...emitted, sequence: ++executorSequence };
      const outcome = receive(host, replayed);
      if (replayed.kind === "checkpoint_complete") {
        expect(outcome).toEqual({ status: "accepted" });
        host.close();
      }
    }

    const outcome = host.checkpointOutcomes()[0];
    expect(outcome).toMatchObject({
      checkpointIndex: 0,
      status: "incomplete",
      acceptedCounts: { network: 1, headers: 0 },
      incompleteSources: expect.arrayContaining(["headers"]),
    });

    expect(host.completeProcess({ eofAtFrameBoundary: true, exitCode: 0, cleanupConfirmed: true })).toBe("succeeded");

    // A second, still-active host rejects the old shape where network-carried
    // headers were counted as a separate source without a headers fact row.
    const rejectingHost = createHost();
    rejectingHost.start();
    receive(rejectingHost, ready!);
    rejectingHost.captureCheckpoint(0);
    let rejectingSequence = ready!.sequence;
    for (const emitted of written.filter((frame) => frame.kind === "checkpoint_fact")) {
      const reservation = { byteLength: emitted.payloadBytes, purpose: "captured_evidence" } as const;
      receive(rejectingHost, makeFrame("budget_reserve", ++rejectingSequence, emitted.attribution, reservation));
      rejectingHost.grantBudget(true);
      receive(rejectingHost, { ...emitted, sequence: ++rejectingSequence });
    }
    const actualComplete = written.find((frame) => frame.kind === "checkpoint_complete");
    expect(actualComplete).toBeDefined();
    const oldCountsShape = {
      ...actualComplete!.metadata,
      counts: { ...(actualComplete!.metadata.counts as Record<string, number>), headers: 1 },
    };
    const badHeaderCount = { ...actualComplete!, sequence: rejectingSequence + 1, metadata: oldCountsShape };
    expect(authorize(rejectingHost, badHeaderCount)).toBe(false);
  });
});

function receive(host: PublicAuditCaptureExecutorHostStateMachineV2, frame: PublicAuditCaptureFrameV2) {
  const header = frameHeader(frame);
  const headerBytes = Buffer.byteLength(JSON.stringify(header), "utf8");
  expect(host.authorizeIncomingHeader(header, headerBytes)).toBe(true);
  return host.receive(frame, headerBytes);
}

function createHost(): PublicAuditCaptureExecutorHostStateMachineV2 {
  return createPublicAuditCaptureExecutorHostStateMachineV2({
    identity: IDENTITY,
    requestedHostname: "example.org",
    targetUrl: "https://example.org/",
    deadlineAt: 50_000,
    proxyUrl: "http://public-capture-proxy:3128",
    profileVersion: "public-audit-v1",
    branch: "reject",
    transportBudget: createPublicAuditCaptureExecutorHostTransportBudgetV2(IDENTITY.analysisId),
  });
}

function authorize(host: PublicAuditCaptureExecutorHostStateMachineV2, frame: PublicAuditCaptureFrameV2): boolean {
  const header = frameHeader(frame);
  return host.authorizeIncomingHeader(header, Buffer.byteLength(JSON.stringify(header), "utf8"));
}

function frameHeader(frame: PublicAuditCaptureFrameV2): PublicAuditCaptureFrameHeaderV2 {
  return {
    protocolVersion: frame.protocolVersion,
    kind: frame.kind,
    sequence: frame.sequence,
    payloadBytes: frame.payloadBytes,
    identity: frame.identity,
    attribution: frame.attribution,
    metadata: frame.metadata,
  };
}

function makeFrame(
  kind: PublicAuditCaptureFrameKindV2,
  sequence: number,
  attribution: PublicAuditCaptureFrameAttributionV2 | null,
  metadata: Record<string, unknown>,
  payload = new Uint8Array(),
): PublicAuditCaptureFrameV2 {
  return { protocolVersion: 2, kind, sequence, payloadBytes: payload.byteLength, identity: IDENTITY, attribution, metadata, payload };
}

function fixtureCheckpoint(): PublicAuditCaptureCheckpointResultV2 {
  return {
    analysisId: IDENTITY.analysisId, runId: IDENTITY.runId, requestId: IDENTITY.requestId,
    requestedHostname: "example.org", contractVersion: 2, ...INITIAL,
    deterministic: {
      checkpoint: { checkpoint: "initial", status: "incomplete", observedAt: "2026-12-11T10:00:00.000Z",
        causeCode: "capture_observation_incomplete", sourceCauses: {
          network: null, dns: "dns_metadata_unavailable", tls: "capture_observation_incomplete",
          headers: "headers_metadata_unavailable",
        } },
      events: [{ sequence: 1, hostname: "example.org", scheme: "https", resourceType: "document", isMainDocument: true,
        outcome: "completed", statusCode: 200, responsePhase: "before_consent", documentSequence: 1,
        connectionSequence: 1, redirect: null, securityHeaders: { hsts: true, xContentTypeOptions: true } }],
      dnsResolutions: [], tlsConnections: [],
    },
    navigation: {
      coverage: { branch: "reject", phase: "before_consent", checkpoint: "initial", status: "complete", causeCode: null },
      events: [{ kind: "requested_document", sequence: 1, fromHostname: "example.org", statusCode: 200 }],
    },
  } as unknown as PublicAuditCaptureCheckpointResultV2;
}
