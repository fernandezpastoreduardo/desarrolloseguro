import { describe, expect, it, vi } from "vitest";
import {
  runPublicAuditCaptureExecutorEntrypointV2,
  type PublicAuditCaptureExecutorEntrypointV2Dependencies,
} from "./public-audit-capture-session-executor-entrypoint-v2.js";
import type { PublicAuditCaptureExecutorSyncStdioV2 } from "./public-audit-capture-executor-sync-stdio-v2.js";
import type {
  PublicAuditCaptureFrameAttributionV2,
  PublicAuditCaptureFrameIdentityV2,
  PublicAuditCaptureFrameKindV2,
  PublicAuditCaptureFrameV2,
} from "./public-audit-capture-frame-codec-v2.js";
import type { PublicAuditCaptureCheckpointResultV2 } from "./public-audit-capture-checkpoints-v2.js";
import type { PublicAuditCaptureRejectBranchRuntimeOptionsV2 } from "./public-audit-capture-reject-branch-runtime-v2.js";
import type { PublicAuditConsentEvidenceV2 } from "./public-audit-capture-consent-evidence-v2.js";

const IDENTITY: PublicAuditCaptureFrameIdentityV2 = {
  analysisId: "11111111-1111-4111-8111-111111111111",
  runId: "22222222-2222-4222-8222-222222222222",
  requestId: "33333333-3333-4333-8333-333333333333",
};
const INITIAL: PublicAuditCaptureFrameAttributionV2 = {
  branch: "reject", phase: "before_consent", checkpoint: "initial",
};
const AFTER: PublicAuditCaptureFrameAttributionV2 = {
  branch: "reject", phase: "rejected", checkpoint: "after_action",
};
const START = {
  branch: "reject", requestedHostname: "example.org", targetUrl: "https://example.org/",
  deadlineAt: 5_000, proxyUrl: "http://public-capture-proxy:3128", profileVersion: "public-audit-v1",
};
const PROMPT_ID = "44444444-4444-4444-8444-444444444444";

describe("public audit session executor entrypoint V2", () => {
  it("keeps checkpoint 0 open through action_result, then captures and closes checkpoint 1", async () => {
    const harness = createHarness([
      inputFrame("start", null, START),
      inputFrame("capture_checkpoint", INITIAL, { checkpointIndex: 0 }),
      inputFrame("consent_decision", INITIAL, {
        promptId: PROMPT_ID, bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "r1",
      }),
      inputFrame("capture_checkpoint", AFTER, { checkpointIndex: 1 }),
      inputFrame("close", null, {}),
    ]);

    await expect(runPublicAuditCaptureExecutorEntrypointV2(harness.dependencies)).resolves.toBe("closed");
    expect(harness.written.map(({ kind }) => kind)).toEqual([
      "ready", "checkpoint_fact", "checkpoint_fact", "consent_prompt", "consent_image",
      "consent_action_result", "checkpoint_complete", "checkpoint_fact", "checkpoint_fact",
      "checkpoint_complete", "closed",
    ]);
    expect(harness.written.findIndex(({ kind }) => kind === "consent_action_result"))
      .toBeLessThan(harness.written.findIndex(({ kind }) => kind === "checkpoint_complete"));
    expect(harness.written.filter(({ kind }) => kind === "checkpoint_complete").map(({ attribution, metadata }) => ({
      attribution, counts: metadata.counts,
    }))).toEqual([
      { attribution: INITIAL, counts: expect.objectContaining({ consent: 1, headers: 0 }) },
      { attribution: AFTER, counts: expect.objectContaining({ consent: 0, headers: 0 }) },
    ]);
    expect(harness.written.filter(({ kind }) => kind === "checkpoint_fact")
      .every(({ metadata }) => metadata.source !== "headers")).toBe(true);
    expect(harness.runtimeCalls).toEqual(["runInitial", "captureCheckpoint:1", "runtime-close", "browser-close"]);
  });

  it("closes a noAction branch as incomplete and never requests checkpoint 1", async () => {
    const harness = createHarness([
      inputFrame("start", null, START),
      inputFrame("capture_checkpoint", INITIAL, { checkpointIndex: 0 }),
      inputFrame("consent_decision", INITIAL, {
        promptId: PROMPT_ID, bannerStatus: "not_found", intent: "none", certainty: "uncertain", controlRef: null,
      }),
      inputFrame("close", null, {}),
    ], { action: { consentAction: "not_applied", consentCauseCode: "consent_decision_unconfirmed" }, imageAvailable: false });

    await expect(runPublicAuditCaptureExecutorEntrypointV2(harness.dependencies)).resolves.toBe("closed");
    const action = harness.written.find(({ kind }) => kind === "consent_action_result");
    expect(action?.metadata).toMatchObject({ outcome: "not_applied", causeCode: "consent_decision_unconfirmed" });
    expect(harness.written.filter(({ kind }) => kind === "checkpoint_complete")).toHaveLength(1);
    expect(harness.written.at(-1)?.kind).toBe("closed");
    expect(harness.runtimeCalls).toEqual(["runInitial", "runtime-close", "browser-close"]);
  });

  it("rejects a checkpoint command with a crossed attribution before capture", async () => {
    const harness = createHarness([
      inputFrame("start", null, START),
      inputFrame("capture_checkpoint", AFTER, { checkpointIndex: 0 }),
    ]);
    await expect(runPublicAuditCaptureExecutorEntrypointV2(harness.dependencies)).rejects.toThrow("capture_protocol_failed");
    expect(harness.runtimeCalls).toEqual(["runtime-close", "browser-close"]);
    expect(harness.written.at(-1)?.kind).toBe("error");
  });

  it("rejects invalid start metadata before launching Chromium", async () => {
    const harness = createHarness([inputFrame("start", null, { ...START, proxyUrl: "http://attacker.example" })]);
    await expect(runPublicAuditCaptureExecutorEntrypointV2(harness.dependencies)).rejects.toThrow("capture_protocol_failed");
    expect(harness.launchBrowser).not.toHaveBeenCalled();
    expect(harness.runtimeCalls).toEqual([]);
    expect(harness.written.at(-1)).toMatchObject({ kind: "error", metadata: { causeCode: "capture_protocol_failed" } });
  });

  it("rejects a non-finite monotonic clock before launching Chromium", async () => {
    const harness = createHarness([inputFrame("start", null, START)]);
    harness.dependencies.now = () => Number.NaN;

    await expect(runPublicAuditCaptureExecutorEntrypointV2(harness.dependencies))
      .rejects.toThrow("capture_protocol_failed");

    expect(harness.launchBrowser).not.toHaveBeenCalled();
    expect(harness.written.at(-1)).toMatchObject({ kind: "error", metadata: { causeCode: "capture_protocol_failed" } });
  });

  it("maps an invalid observer action to an allowlisted protocol error frame", async () => {
    const harness = createHarness([
      inputFrame("start", null, START),
      inputFrame("capture_checkpoint", INITIAL, { checkpointIndex: 0 }),
      inputFrame("consent_decision", INITIAL, {
        promptId: PROMPT_ID, bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "r1",
      }),
    ], { action: { consentAction: "invalid", consentCauseCode: null } as never });

    await expect(runPublicAuditCaptureExecutorEntrypointV2(harness.dependencies))
      .rejects.toThrow("capture_protocol_failed");

    expect(harness.written.at(-1)).toMatchObject({ kind: "error", metadata: { causeCode: "capture_protocol_failed" } });
    expect(harness.written.some(({ kind }) => kind === "closed")).toBe(false);
    expect(harness.runtimeCalls.slice(-2)).toEqual(["runtime-close", "browser-close"]);
  });
});

function createHarness(
  frames: PublicAuditCaptureFrameV2[],
  options: { action?: { consentAction: "applied" | "not_applied" | "uncertain"; consentCauseCode: string | null }; imageAvailable?: boolean } = {},
) {
  const queue = [...frames];
  const written: PublicAuditCaptureFrameV2[] = [];
  const runtimeCalls: string[] = [];
  const io: PublicAuditCaptureExecutorSyncStdioV2 = {
    readFrame: vi.fn(() => queue.shift() ?? null),
    writeFrame: vi.fn((kind, attribution, metadata, payload = new Uint8Array()) => {
      const frame = outputFrame(kind, attribution, metadata, payload, written.length + 1);
      written.push(frame);
      return frame;
    }),
    reserve: vi.fn(),
    get identity() { return IDENTITY; },
  };
  const browser = { page: {} as never, context: {} as never, close: vi.fn(async () => { runtimeCalls.push("browser-close"); }) };
  const launchBrowser = vi.fn(async () => browser);
  let runtimeOptions: PublicAuditCaptureRejectBranchRuntimeOptionsV2 | null = null;
  const createRuntime = vi.fn((input: PublicAuditCaptureRejectBranchRuntimeOptionsV2) => {
    runtimeOptions = input;
    return {
      async runInitial() {
        runtimeCalls.push("runInitial");
        await input.publishCheckpoint(0, checkpoint(INITIAL));
        await input.publishConsent(consentEvidence(options.imageAvailable ?? true));
        const decision = await input.receiveDecision();
        expect(decision.promptId).toBe(PROMPT_ID);
        return options.action ?? { consentAction: "applied", consentCauseCode: null };
      },
      async captureCheckpoint(index: 0 | 1) {
        runtimeCalls.push(`captureCheckpoint:${index}`);
        const value = checkpoint(AFTER);
        await input.publishCheckpoint(1, value);
        return value;
      },
      async close() { runtimeCalls.push("runtime-close"); },
    } as ReturnType<typeof import("./public-audit-capture-reject-branch-runtime-v2.js").createPublicAuditCaptureRejectBranchRuntimeV2>;
  });
  const dependencies: PublicAuditCaptureExecutorEntrypointV2Dependencies = {
    io, launchBrowser, createRuntime,
    signal: new AbortController().signal,
    now: () => 100,
    nowDate: () => new Date("2026-12-11T10:00:00.000Z"),
  };
  return { dependencies, written, runtimeCalls, launchBrowser, get runtimeOptions() { return runtimeOptions; } };
}

function checkpoint(attribution: PublicAuditCaptureFrameAttributionV2): PublicAuditCaptureCheckpointResultV2 {
  return {
    analysisId: IDENTITY.analysisId, runId: IDENTITY.runId, requestId: IDENTITY.requestId,
    requestedHostname: "example.org", contractVersion: 2, ...attribution,
    deterministic: {
      checkpoint: { checkpoint: attribution.checkpoint, status: "incomplete", observedAt: "2026-12-11T10:00:00.000Z",
        causeCode: "capture_observation_incomplete", sourceCauses: {
          network: "capture_observation_incomplete", dns: "dns_metadata_unavailable", tls: "capture_observation_incomplete",
          headers: "headers_metadata_unavailable",
        } },
      events: [{ sequence: 1, hostname: "example.org", scheme: "https", resourceType: "document", isMainDocument: true,
        outcome: "completed", statusCode: 200, responsePhase: "before_consent", documentSequence: 1,
        connectionSequence: 1, redirect: null, securityHeaders: { hsts: true, xContentTypeOptions: true } }],
      dnsResolutions: [], tlsConnections: [],
    },
    navigation: {
      coverage: { branch: attribution.branch, phase: attribution.phase, checkpoint: attribution.checkpoint,
        status: "complete", causeCode: null },
      events: [{ kind: "requested_document", sequence: 1, fromHostname: "example.org", statusCode: 200 }],
    },
  } as unknown as PublicAuditCaptureCheckpointResultV2;
}

function consentEvidence(imageAvailable: boolean): PublicAuditConsentEvidenceV2 {
  const prompt = {
    schemaVersion: "public-audit-consent-prompt-v1" as const, promptId: PROMPT_ID,
    requiredIntent: "reject_all" as const, imageAvailable: true as const,
    width: 10, height: 10, controls: [{ controlRef: "r1", role: "button" as const, name: "Reject all", visible: true as const, enabled: true }],
  };
  return imageAvailable
    ? { status: "ready", prompt, image: Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), resolveControl: () => ({ role: "button", name: "Reject all" }) }
    : { status: "unavailable", prompt: { ...prompt, imageAvailable: false }, causeCode: "consent_capture_unavailable" };
}

function inputFrame(
  kind: PublicAuditCaptureFrameKindV2,
  attribution: PublicAuditCaptureFrameAttributionV2 | null,
  metadata: Record<string, unknown>,
): PublicAuditCaptureFrameV2 {
  return { protocolVersion: 2, kind, sequence: 1, payloadBytes: 0, identity: IDENTITY, attribution, metadata, payload: new Uint8Array() };
}

function outputFrame(
  kind: PublicAuditCaptureFrameKindV2,
  attribution: PublicAuditCaptureFrameAttributionV2 | null,
  metadata: Record<string, unknown>,
  payload: Uint8Array,
  sequence: number,
): PublicAuditCaptureFrameV2 {
  return { protocolVersion: 2, kind, sequence, payloadBytes: payload.byteLength, identity: IDENTITY, attribution, metadata, payload };
}
