import { describe, expect, it } from "vitest";
import {
  runPublicAuditCaptureRejectBranchHostFlowV2,
} from "./public-audit-capture-reject-branch-host-flow-v2.js";
import type {
  PublicAuditCaptureDockerExecutorBridgeEventV2,
  PublicAuditCaptureDockerExecutorBridgeV2,
} from "./public-audit-capture-docker-executor-bridge-v2.js";
import type { PublicAuditCaptureFrameV2 } from "./public-audit-capture-frame-codec-v2.js";
import type { PublicAuditLunaConsentDecisionV2 } from "./public-audit-luna-consent-decision-client-v2.js";

const IDENTITY = {
  analysisId: "11111111-1111-4111-8111-111111111111",
  runId: "22222222-2222-4222-8222-222222222222",
  requestId: "33333333-3333-4333-8333-333333333333",
} as const;
const ATTRIBUTIONS = [
  { branch: "reject", phase: "before_consent", checkpoint: "initial" },
  { branch: "reject", phase: "rejected", checkpoint: "after_action" },
] as const;

describe("public audit reject branch runtime V2", () => {
  it("waits for checkpoint 0 completion, decides once, then requests checkpoint 1", async () => {
    const bridge = new FakeBridge([
      factEvent(ATTRIBUTIONS[0]), promptEvent(true), imageEvent(), completeEvent(0),
      factEvent(ATTRIBUTIONS[1]), completeEvent(1),
    ]);
    const client = createClient();

    const result = await runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, client));

    expect(bridge.calls).toEqual(["start", "checkpoint:0", "decision", "checkpoint:1"]);
    expect(client.calls).toBe(1);
    expect(result).toMatchObject({ consent: "confirmed", initial: { checkpointIndex: 0 }, afterAction: { checkpointIndex: 1 } });
    expect(result.initialFacts).toHaveLength(1);
    expect(result.afterActionFacts).toHaveLength(1);
  });

  it("sends noAction without Luna and never requests checkpoint 1 when the image is unavailable", async () => {
    const bridge = new FakeBridge([promptEvent(false), completeEvent(0, "incomplete")]);
    const client = createClient();

    const result = await runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, client));

    expect(bridge.calls).toEqual(["start", "checkpoint:0", "decision"]);
    expect(bridge.decisions[0]).toMatchObject({ intent: "none", certainty: "uncertain", controlRef: null });
    expect(client.calls).toBe(0);
    expect(result).toMatchObject({ consent: "not_authorized", afterAction: null, initial: { status: "incomplete" } });
    expect(bridge.aborts).toBe(0);
  });

  it("does not request checkpoint 1 after an uncertain Luna decision", async () => {
    const bridge = new FakeBridge([promptEvent(true), imageEvent(), completeEvent(0, "incomplete")]);
    const client = createClient({ certainty: "uncertain", bannerStatus: "ambiguous", intent: "none", controlRef: null });

    const result = await runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, client));

    expect(bridge.calls).toEqual(["start", "checkpoint:0", "decision"]);
    expect(client.calls).toBe(1);
    expect(result.consent).toBe("not_authorized");
    expect(result.afterAction).toBeNull();
  });

  it("fails closed and aborts when no correlated prompt is emitted", async () => {
    const bridge = new FakeBridge([completeEvent(0)]);

    await expect(runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, createClient())))
      .rejects.toThrow("capture_protocol_failed");

    expect(bridge.calls).toEqual(["start", "checkpoint:0", "abort"]);
    expect(bridge.aborts).toBe(1);
  });
});

function input(bridge: FakeBridge, client: ReturnType<typeof createClient>) {
  return {
    bridge: bridge as unknown as PublicAuditCaptureDockerExecutorBridgeV2,
    client,
    signal: new AbortController().signal,
    deadlineAt: 1_000,
    now: () => 1,
  };
}

function createClient(output: Omit<PublicAuditLunaConsentDecisionV2, "promptId"> = {
  bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "reject",
}) {
  return {
    calls: 0,
    async interpret(prompt: { promptId: string }, image: Uint8Array): Promise<PublicAuditLunaConsentDecisionV2> {
      this.calls += 1;
      void image;
      return { promptId: prompt.promptId, ...output };
    },
  };
}

class FakeBridge {
  calls: string[] = [];
  decisions: Parameters<PublicAuditCaptureDockerExecutorBridgeV2["decideConsent"]>[0][] = [];
  aborts = 0;

  constructor(private readonly events: PublicAuditCaptureDockerExecutorBridgeEventV2[]) {}

  async start(): Promise<void> { this.calls.push("start"); }
  async captureCheckpoint(index: number): Promise<void> { this.calls.push(`checkpoint:${index}`); }
  async receiveNext(): Promise<PublicAuditCaptureDockerExecutorBridgeEventV2> {
    const event = this.events.shift();
    if (!event) throw new Error("unexpected_receive");
    return event;
  }
  async decideConsent(decision: Parameters<PublicAuditCaptureDockerExecutorBridgeV2["decideConsent"]>[0]): Promise<void> {
    this.calls.push("decision");
    this.decisions.push(decision);
  }
  async abort(): Promise<void> { this.calls.push("abort"); this.aborts += 1; }
}

function promptEvent(imageAvailable: boolean): PublicAuditCaptureDockerExecutorBridgeEventV2 {
  return {
    kind: "consent_prompt",
    prompt: {
      schemaVersion: "public-audit-consent-prompt-v1",
      promptId: "44444444-4444-4444-8444-444444444444",
      requiredIntent: "reject_all",
      imageAvailable,
      width: 800,
      height: 600,
      controls: [{ controlRef: "reject", role: "button", name: "Reject all", visible: true, enabled: true }],
    },
  };
}

function imageEvent(): PublicAuditCaptureDockerExecutorBridgeEventV2 {
  return { kind: "consent_image", promptId: "44444444-4444-4444-8444-444444444444", payload: new Uint8Array([1]) };
}

function factEvent(
  attribution: (typeof ATTRIBUTIONS)[number],
): PublicAuditCaptureDockerExecutorBridgeEventV2 {
  const frame: PublicAuditCaptureFrameV2 = {
    protocolVersion: 2,
    kind: "checkpoint_fact",
    sequence: 4,
    payloadBytes: 2,
    identity: IDENTITY,
    attribution,
    metadata: { source: "consent", factSequence: 1 },
    payload: new Uint8Array([123, 125]),
  };
  return { kind: "checkpoint_fact", frame };
}

function completeEvent(index: 0 | 1, status: "complete" | "incomplete" = "complete"):
  PublicAuditCaptureDockerExecutorBridgeEventV2 {
  return {
    kind: "checkpoint_complete",
    checkpoint: {
      checkpointIndex: index,
      status,
      causeCode: status === "complete" ? null : "capture_observation_incomplete",
      incompleteSources: status === "complete" ? [] : ["consent"],
      acceptedCounts: { network: 0, dns: 0, tls: 0, headers: 0, navigation: 0, payload: 0, cookie: 0,
        storage: 0, websocket: 0, beacon: 0, iframe: 0, deferred_script: 0, form: 0, consent: 0 },
    },
  };
}
