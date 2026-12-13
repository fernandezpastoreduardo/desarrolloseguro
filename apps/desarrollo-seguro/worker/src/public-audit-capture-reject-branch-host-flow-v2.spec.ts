import { describe, expect, it } from "vitest";
import {
  runPublicAuditCaptureRejectBranchStartedHostFlowV2,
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
const PROMPT_ID = "44444444-4444-4444-8444-444444444444";

describe("public audit reject branch host flow V2", () => {
  it("continues a prestarted bridge without repeating attach, topology inspection or start", async () => {
    const bridge = new FakeBridge([completeEvent(0, "incomplete", 0)]);
    const hostInput = input(bridge, createClient());

    const result = await runPublicAuditCaptureRejectBranchStartedHostFlowV2({
      client: hostInput.client,
      signal: hostInput.signal,
      deadlineAt: hostInput.deadlineAt,
      now: hostInput.now,
      bridge: bridge as unknown as Pick<PublicAuditCaptureDockerExecutorBridgeV2,
        "captureCheckpoint" | "receiveNext" | "decideConsent" | "abort">,
    });

    expect(result).toMatchObject({ consent: "not_authorized", initial: { checkpointIndex: 0 } });
    expect(bridge.calls).toEqual(["checkpoint:0"]);
  });

  it("does not send protocol start when runtime topology inspection rejects the attached executor", async () => {
    const bridge = new FakeBridge([]);

    await expect(runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, createClient(), async () => false)))
      .rejects.toThrow("capture_protocol_failed");

    expect(bridge.calls).toEqual(["attach", "inspect", "abort"]);
    expect(bridge.aborts).toBe(1);
  });
  it("retains only the sanitized applied outcome and then requests checkpoint 1", async () => {
    const bridge = new FakeBridge([
      factEvent(ATTRIBUTIONS[0]), promptEvent(true), imageEvent(), actionResultEvent("applied", null),
      completeEvent(0, "incomplete", 1, false), factEvent(ATTRIBUTIONS[1]), completeEvent(1),
    ]);
    const client = createClient();

    const result = await runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, client));

    expect(bridge.calls).toEqual(["attach", "inspect", "start", "checkpoint:0", "decision", "checkpoint:1"]);
    expect(client.calls).toBe(1);
    expect(result).toMatchObject({
      consent: "confirmed", initial: { checkpointIndex: 0, status: "incomplete" }, afterAction: { checkpointIndex: 1 },
      consentActionResult: { outcome: "applied", causeCode: null },
    });
    if (!result.consentActionResult) throw new Error("expected consent action result");
    expect(Object.keys(result.consentActionResult).sort()).toEqual(["causeCode", "outcome"]);
    expect(result.initialFacts).toHaveLength(1);
    expect(result.afterActionFacts).toHaveLength(1);
  });

  it("retains not_applied for noAction, requires incomplete consent, and never requests checkpoint 1", async () => {
    const bridge = new FakeBridge([
      promptEvent(false), actionResultEvent("not_applied", "consent_capture_unavailable"), completeEvent(0, "incomplete"),
    ]);
    const client = createClient();

    const result = await runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, client));

    expect(bridge.calls).toEqual(["attach", "inspect", "start", "checkpoint:0", "decision"]);
    expect(bridge.decisions[0]).toMatchObject({ intent: "none", certainty: "uncertain", controlRef: null });
    expect(client.calls).toBe(0);
    expect(result).toMatchObject({ consent: "not_authorized", afterAction: null, initial: { status: "incomplete" } });
    expect(result.consentActionResult).toEqual({ outcome: "not_applied", causeCode: "consent_capture_unavailable" });
    expect(bridge.aborts).toBe(0);
  });

  it("retains not_applied when Luna returns an unconfirmed decision", async () => {
    const bridge = new FakeBridge([
      promptEvent(true), imageEvent(), actionResultEvent("not_applied", "consent_decision_unconfirmed"),
      completeEvent(0, "incomplete"),
    ]);
    const client = createClient({ certainty: "uncertain", bannerStatus: "ambiguous", intent: "none", controlRef: null });

    const result = await runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, client));

    expect(bridge.calls).toEqual(["attach", "inspect", "start", "checkpoint:0", "decision"]);
    expect(client.calls).toBe(1);
    expect(result.consentActionResult).toEqual({ outcome: "not_applied", causeCode: "consent_decision_unconfirmed" });
    expect(result.consent).toBe("not_authorized");
  });

  it("retains an uncertain result after an authorized decision and stops at checkpoint 0", async () => {
    const bridge = new FakeBridge([
      promptEvent(true), imageEvent(), actionResultEvent("uncertain", "consent_action_outcome_uncertain"),
      completeEvent(0, "incomplete"),
    ]);

    const result = await runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, createClient()));

    expect(bridge.calls).toEqual(["attach", "inspect", "start", "checkpoint:0", "decision"]);
    expect(result).toMatchObject({
      consent: "not_authorized", afterAction: null,
      consentActionResult: { outcome: "uncertain", causeCode: "consent_action_outcome_uncertain" },
    });
  });

  it("retains a concrete not_applied action even when Luna authorized the intent", async () => {
    const bridge = new FakeBridge([
      promptEvent(true), imageEvent(), actionResultEvent("not_applied", "consent_control_stale"),
      completeEvent(0, "incomplete"),
    ]);

    const result = await runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, createClient()));

    expect(result.consent).toBe("not_authorized");
    expect(result.consentActionResult).toEqual({ outcome: "not_applied", causeCode: "consent_control_stale" });
    expect(bridge.calls).toEqual(["attach", "inspect", "start", "checkpoint:0", "decision"]);
  });

  it("rejects noAction when the executor claims applied or completes the consent source", async () => {
    for (const events of [
      [promptEvent(false), actionResultEvent("applied", null), completeEvent(0)],
      [promptEvent(false), actionResultEvent("not_applied", "consent_capture_unavailable"), completeEvent(0)],
    ]) {
      const bridge = new FakeBridge(events);
      await expect(runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, createClient())))
        .rejects.toThrow("capture_protocol_failed");
      expect(bridge.aborts).toBe(1);
    }
  });

  it("rejects a not_applied result if checkpoint 0 claims consent complete", async () => {
    const bridge = new FakeBridge([
      promptEvent(true), imageEvent(), actionResultEvent("not_applied", "consent_control_stale"), completeEvent(0),
    ]);

    await expect(runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, createClient())))
      .rejects.toThrow("capture_protocol_failed");
    expect(bridge.aborts).toBe(1);
  });

  it("fails closed and aborts when the action result is missing", async () => {
    const bridge = new FakeBridge([promptEvent(true), imageEvent(), completeEvent(0)]);

    await expect(runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, createClient())))
      .rejects.toThrow("capture_protocol_failed");

    expect(bridge.calls).toEqual(["attach", "inspect", "start", "checkpoint:0", "decision", "abort"]);
    expect(bridge.aborts).toBe(1);
  });

  it("rejects duplicate action results", async () => {
    const bridge = new FakeBridge([
      promptEvent(true), imageEvent(), actionResultEvent("applied", null), actionResultEvent("applied", null), completeEvent(0),
    ]);

    await expect(runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, createClient())))
      .rejects.toThrow("capture_protocol_failed");
    expect(bridge.aborts).toBe(1);
  });

  it("rejects a result correlated to another prompt or intent", async () => {
    const cases = [
      actionResultEvent("applied", null, "55555555-5555-4555-8555-555555555555"),
      actionResultEvent("applied", null, PROMPT_ID, "reject_optional"),
    ];
    for (const resultEvent of cases) {
      const bridge = new FakeBridge([promptEvent(true), imageEvent(), resultEvent, completeEvent(0)]);
      await expect(runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, createClient())))
        .rejects.toThrow("capture_protocol_failed");
      expect(bridge.aborts).toBe(1);
    }
  });

  it("rejects an action result before its prompt and unexpected consent facts", async () => {
    const resultBeforePrompt = new FakeBridge([actionResultEvent("applied", null)]);
    await expect(runPublicAuditCaptureRejectBranchHostFlowV2(input(resultBeforePrompt, createClient())))
      .rejects.toThrow("capture_protocol_failed");
    expect(resultBeforePrompt.aborts).toBe(1);

    const consentFact = new FakeBridge([
      { ...factEvent(ATTRIBUTIONS[0]), frame: { ...factEvent(ATTRIBUTIONS[0]).frame, metadata: { source: "consent", factSequence: 1 } } },
    ]);
    await expect(runPublicAuditCaptureRejectBranchHostFlowV2(input(consentFact, createClient())))
      .rejects.toThrow("capture_protocol_failed");
    expect(consentFact.aborts).toBe(1);
  });

  it("rejects a checkpoint without the expected consent row count", async () => {
    const bridge = new FakeBridge([
      promptEvent(true), imageEvent(), actionResultEvent("applied", null), completeEvent(0, "complete", 0),
    ]);

    await expect(runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, createClient())))
      .rejects.toThrow("capture_protocol_failed");
    expect(bridge.aborts).toBe(1);
  });

  it("returns a no-action partial result when no prompt or action result exists", async () => {
    const bridge = new FakeBridge([completeEvent(0, "incomplete", 0)]);

    const result = await runPublicAuditCaptureRejectBranchHostFlowV2(input(bridge, createClient()));

    expect(result).toMatchObject({
      initial: { status: "incomplete", acceptedCounts: { consent: 0 } },
      consentActionResult: null, consent: "not_authorized", afterAction: null,
    });
    expect(bridge.calls).toEqual(["attach", "inspect", "start", "checkpoint:0"]);
    expect(bridge.aborts).toBe(0);
  });
});

function input(bridge: FakeBridge, client: ReturnType<typeof createClient>, inspectRuntimeTopology: () => Promise<boolean> = async () => true) {
  return {
    bridge: bridge as unknown as PublicAuditCaptureDockerExecutorBridgeV2,
    inspectRuntimeTopology: async () => { bridge.calls.push("inspect"); return inspectRuntimeTopology(); },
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

  async attach(): Promise<void> { this.calls.push("attach"); }
  async verifyRuntimeTopology(verify: () => Promise<boolean>): Promise<void> {
    if (!await verify()) throw new Error("capture_protocol_failed");
  }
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
      promptId: PROMPT_ID,
      requiredIntent: "reject_all",
      imageAvailable,
      width: 800,
      height: 600,
      controls: [{ controlRef: "reject", role: "button", name: "Reject all", visible: true, enabled: true }],
    },
  };
}

function imageEvent(): PublicAuditCaptureDockerExecutorBridgeEventV2 {
  return { kind: "consent_image", promptId: PROMPT_ID, payload: new Uint8Array([1]) };
}

function actionResultEvent(
  outcome: "applied" | "not_applied" | "uncertain",
  causeCode: string | null,
  promptId = PROMPT_ID,
  requiredIntent: "reject_all" | "reject_optional" = "reject_all",
): PublicAuditCaptureDockerExecutorBridgeEventV2 {
  return {
    kind: "consent_action_result",
    result: { promptId, requiredIntent, outcome, causeCode } as never,
  };
}

function factEvent(
  attribution: (typeof ATTRIBUTIONS)[number],
): Extract<PublicAuditCaptureDockerExecutorBridgeEventV2, { kind: "checkpoint_fact" }> {
  const frame: PublicAuditCaptureFrameV2 = {
    protocolVersion: 2,
    kind: "checkpoint_fact",
    sequence: 4,
    payloadBytes: 2,
    identity: IDENTITY,
    attribution,
    metadata: { source: "network", factSequence: 1 },
    payload: new Uint8Array([123, 125]),
  };
  return { kind: "checkpoint_fact", frame };
}

function completeEvent(
  index: 0 | 1,
  status: "complete" | "incomplete" = "complete",
  consentCount = index === 0 ? 1 : 0,
  consentIncomplete = status === "incomplete",
): PublicAuditCaptureDockerExecutorBridgeEventV2 {
  return {
    kind: "checkpoint_complete",
    checkpoint: {
      checkpointIndex: index,
      status,
      causeCode: status === "complete" ? null : "capture_observation_incomplete",
      incompleteSources: status === "complete" ? [] : [consentIncomplete ? "consent" : "dns"],
      acceptedCounts: { network: 0, dns: 0, tls: 0, headers: 0, navigation: 0, payload: 0, cookie: 0,
        storage: 0, websocket: 0, beacon: 0, iframe: 0, deferred_script: 0, form: 0, consent: consentCount },
    },
  };
}
