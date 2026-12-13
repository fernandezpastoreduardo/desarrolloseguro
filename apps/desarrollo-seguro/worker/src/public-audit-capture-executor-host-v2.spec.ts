import { describe, expect, it } from "vitest";
import {
  createPublicAuditCaptureExecutorHostStateMachineV2,
  createPublicAuditCaptureExecutorHostTransportBudgetV2,
  PUBLIC_AUDIT_CAPTURE_EXECUTOR_CONTROL_HEADER_LIMIT_V2,
  PUBLIC_AUDIT_CAPTURE_EXECUTOR_FRAME_LIMIT_V2,
  PUBLIC_AUDIT_CAPTURE_EXECUTOR_RESERVE_LIMIT_V2,
  type PublicAuditCaptureExecutorHostStateMachineV2,
} from "./public-audit-capture-executor-host-v2.js";
import type {
  PublicAuditCaptureFrameAttributionV2,
  PublicAuditCaptureFrameHeaderV2,
  PublicAuditCaptureFrameIdentityV2,
  PublicAuditCaptureFrameV2,
} from "./public-audit-capture-frame-codec-v2.js";

const IDENTITY: PublicAuditCaptureFrameIdentityV2 = {
  analysisId: "11111111-1111-4111-8111-111111111111",
  runId: "22222222-2222-4222-8222-222222222222",
  requestId: "33333333-3333-4333-8333-333333333333",
};
const TARGET = {
  requestedHostname: "example.org",
  targetUrl: "https://example.org/",
  deadlineAt: 50_000,
  proxyUrl: "http://public-capture-proxy:3128",
  profileVersion: "public-audit-v1",
};
const ATTRIBUTIONS: readonly PublicAuditCaptureFrameAttributionV2[] = [
  { branch: "reject", phase: "before_consent", checkpoint: "initial" },
  { branch: "reject", phase: "rejected", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_reload" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_reload" },
];
const SOURCES = [
  "network", "dns", "tls", "headers", "navigation", "payload", "cookie", "storage", "websocket", "beacon",
  "iframe", "deferred_script", "form", "consent",
] as const;

describe("public audit capture executor host state machine V2", () => {
  it("stops a reject branch when consent action evidence is missing, then closes cleanly", () => {
    const host = makeHost("reject");
    const start = host.start();
    expect(start.kind).toBe("start");
    expect(start.sequence).toBe(1);
    expect(start.metadata).toMatchObject({ ...TARGET, branch: "reject" });
    receiveFrame(host, executorFrame("ready", 1, null, {}), 128);

    const attribution = ATTRIBUTIONS[0]!;
    const capture = host.captureCheckpoint(0);
    expect(capture.metadata.checkpointIndex).toBe(0);
    receiveFrame(host, executorFrame("budget_reserve", 2, attribution, {
      byteLength: 64, purpose: "captured_evidence",
    }), 180);
    const grant = host.grantBudget(true);
    expect(grant.metadata).toMatchObject({ decision: "granted", causeCode: null });
    receiveFrame(host, executorFrame("checkpoint_fact", 3, attribution,
      { source: "network", factSequence: 1 }, Buffer.from("{}")), 160);
    receiveFrame(host, executorFrame("checkpoint_complete", 4, attribution, {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts({ network: 1 }),
      sourceCoverage: sourceCoverage({ network: { status: "complete", causeCode: null } }),
    }), 190);
    expect(host.checkpointOutcomes()[0]).toMatchObject({ status: "incomplete", incompleteSources: UNSUPPORTED_SOURCES });
    expect(() => host.captureCheckpoint(1)).toThrow("capture_checkpoint_invalid");

    const close = host.close();
    expect(close.kind).toBe("close");
    receiveFrame(host, executorFrame("closed", 5, null, {}), 128);
    expect(host.completeProcess({ eofAtFrameBoundary: true, exitCode: 0, cleanupConfirmed: true }))
      .toBe("succeeded");
  });

  it("stops accept-withdraw at its first checkpoint until action evidence is implemented", () => {
    const host = readyHost("accept_withdraw");
    expect(() => host.captureCheckpoint(3)).toThrow("capture_checkpoint_invalid");
    expect(host.captureCheckpoint(2).metadata.checkpointIndex).toBe(2);
    receiveFrame(host, executorFrame("checkpoint_complete", 2, ATTRIBUTIONS[2]!, {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
      sourceCoverage: sourceCoverage(),
    }), 190);
    expect(host.checkpointOutcomes()[0]).toMatchObject({ status: "incomplete" });
    expect(() => host.captureCheckpoint(3)).toThrow("capture_checkpoint_invalid");
    expect(host.close().kind).toBe("close");
  });

  it("requires per-source coverage and carries incomplete sources into checkpoint outcomes", () => {
    const missingCoverage = readyCheckpointHost("reject", 0);
    const missing = executorFrame("checkpoint_complete", 2, ATTRIBUTIONS[0]!, {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(), sourceCoverage: {},
    });
    expect(missingCoverage.authorizeIncomingHeader(headerOf(missing), 190)).toBe(false);

    const partial = readyCheckpointHost("reject", 0);
    receiveFrame(partial, executorFrame("checkpoint_complete", 2, ATTRIBUTIONS[0]!, {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
      sourceCoverage: sourceCoverage({ websocket: {
        status: "incomplete", causeCode: "capture_observation_incomplete",
      } }),
    }), 190);
    expect(partial.checkpointOutcomes()[0]).toMatchObject({
      status: "incomplete", incompleteSources: expect.arrayContaining(["websocket", ...UNSUPPORTED_SOURCES]),
    });

    const contradictory = readyCheckpointHost("reject", 0);
    const completeWithPartialSource = executorFrame("checkpoint_complete", 2, ATTRIBUTIONS[0]!, {
      status: "complete", causeCode: null, counts: sourceCounts(),
      sourceCoverage: sourceCoverage({ websocket: {
        status: "incomplete", causeCode: "capture_observation_incomplete",
      } }),
    });
    expect(contradictory.authorizeIncomingHeader(headerOf(completeWithPartialSource), 190)).toBe(false);
  });

  it("shares row caps across branch instances and repeated phase checkpoints", () => {
    const navigationBudget = createPublicAuditCaptureExecutorHostTransportBudgetV2(IDENTITY.analysisId);
    for (let sequence = 1; sequence <= 400; sequence += 1) {
      expect(navigationBudget.claimFact(ATTRIBUTIONS[0]!, "navigation", sequence)).toBe(true);
    }
    expect(navigationBudget.claimFact(ATTRIBUTIONS[2]!, "navigation", 1)).toBe(false);

    const phaseBudget = createPublicAuditCaptureExecutorHostTransportBudgetV2(IDENTITY.analysisId);
    for (let sequence = 1; sequence <= 400; sequence += 1) {
      expect(phaseBudget.claimFact(ATTRIBUTIONS[3]!, "network", sequence)).toBe(true);
    }
    expect(phaseBudget.claimFact(ATTRIBUTIONS[4]!, "network", 1)).toBe(false);
    expect(phaseBudget.claimFact(ATTRIBUTIONS[3]!, "dns", 1)).toBe(true);
    expect(phaseBudget.claimFact(ATTRIBUTIONS[5]!, "network", 1)).toBe(true);
  });

  it("marks an over-cap fact's checkpoint incomplete without treating it as a protocol error", () => {
    const budget = createPublicAuditCaptureExecutorHostTransportBudgetV2(IDENTITY.analysisId);
    for (let sequence = 1; sequence <= 400; sequence += 1) {
      budget.claimFact(ATTRIBUTIONS[1]!, "navigation", sequence);
    }
    const host = makeHost("reject", budget);
    host.start();
    receiveFrame(host, executorFrame("ready", 1, null, {}), 128);
    host.captureCheckpoint(0);
    receiveFrame(host, executorFrame("budget_reserve", 2, ATTRIBUTIONS[0]!, {
      byteLength: 2, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    const rowResult = receiveFrame(host, executorFrame("checkpoint_fact", 3, ATTRIBUTIONS[0]!, {
      source: "navigation", factSequence: 1,
    }, Buffer.from("{}")), 160);
    expect(rowResult).toEqual({
      status: "discarded_row_limit", checkpointIndex: 0, source: "navigation",
      causeCode: "capture_budget_exceeded",
    });
    expect(receiveFrame(host, executorFrame("checkpoint_complete", 4, ATTRIBUTIONS[0]!, {
      status: "incomplete", causeCode: "capture_budget_exceeded", counts: sourceCounts({ navigation: 1 }),
      sourceCoverage: sourceCoverage({ navigation: { status: "incomplete", causeCode: "capture_budget_exceeded" } }),
    }), 190)).toEqual({ status: "accepted" });
    expect(host.checkpointOutcomes()).toEqual([{
      checkpointIndex: 0,
      status: "incomplete",
      causeCode: "capture_budget_exceeded",
      incompleteSources: expect.arrayContaining(["navigation", ...UNSUPPORTED_SOURCES]),
      acceptedCounts: sourceCounts(),
    }]);
  });

  it("allows a single correlated image and consent decision, but rejects stale prompts", () => {
    const host = readyCheckpointHost("reject", 0);
    const attribution = ATTRIBUTIONS[0]!;
    const promptId = "44444444-4444-4444-8444-444444444444";
    const promptPayload = consentPromptPayload();
    receiveFrame(host, executorFrame("budget_reserve", 2, attribution, {
      byteLength: promptPayload.byteLength, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    const promptResult = receiveFrame(host, executorFrame("consent_prompt", 3, attribution, {
      promptId, requiredIntent: "reject_all", width: 320, height: 180, controlCount: 1, imageAvailable: true,
    }, promptPayload), 200);
    expect(promptResult).toEqual({
      status: "consent_prompt",
      untrustedPrompt: {
        schemaVersion: "public-audit-consent-prompt-v1", promptId, requiredIntent: "reject_all",
        imageAvailable: true, width: 320, height: 180,
        controls: [{ controlRef: "r1", role: "button", name: "Reject all", visible: true, enabled: true }],
      },
    });
    expect("payload" in promptResult).toBe(false);
    receiveFrame(host, executorFrame("budget_reserve", 4, attribution, {
      byteLength: 8, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    receiveFrame(host, executorFrame("consent_image", 5, attribution, {
      promptId, mediaType: "image/png",
    }, pngPayload()), 180);

    expect(() => host.decideConsent({
      promptId: "55555555-5555-4555-8555-555555555555", bannerStatus: "confirmed",
      intent: "reject_all", certainty: "confirmed", controlRef: "r1",
    })).toThrow("consent_decision_invalid");
    const decision = host.decideConsent({
      promptId, bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "r1",
    });
    expect(decision.kind).toBe("consent_decision");
    expect(() => host.decideConsent({
      promptId, bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "r1",
    })).toThrow("consent_decision_invalid");
  });

  it("requires an announced image before a consent decision and never authorizes without visual evidence", () => {
    const host = readyCheckpointHost("reject", 0);
    const attribution = ATTRIBUTIONS[0]!;
    const promptId = "44444444-4444-4444-8444-444444444444";
    const payload = consentPromptPayload();
    receiveFrame(host, executorFrame("budget_reserve", 2, attribution, {
      byteLength: payload.byteLength, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    receiveFrame(host, executorFrame("consent_prompt", 3, attribution, {
      promptId, requiredIntent: "reject_all", width: 320, height: 180, controlCount: 1, imageAvailable: true,
    }, payload), 200);
    expect(() => host.decideConsent({
      promptId, bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "r1",
    })).toThrow("consent_decision_invalid");

    const noImageHost = readyCheckpointHost("reject", 0);
    receiveFrame(noImageHost, executorFrame("budget_reserve", 2, attribution, {
      byteLength: payload.byteLength, purpose: "captured_evidence",
    }), 180);
    noImageHost.grantBudget(true);
    receiveFrame(noImageHost, executorFrame("consent_prompt", 3, attribution, {
      promptId, requiredIntent: "reject_all", width: 320, height: 180, controlCount: 1, imageAvailable: false,
    }, payload), 200);
    const unexpectedImageHost = readyCheckpointHost("reject", 0);
    receiveFrame(unexpectedImageHost, executorFrame("budget_reserve", 2, attribution, {
      byteLength: payload.byteLength, purpose: "captured_evidence",
    }), 180);
    unexpectedImageHost.grantBudget(true);
    receiveFrame(unexpectedImageHost, executorFrame("consent_prompt", 3, attribution, {
      promptId, requiredIntent: "reject_all", width: 320, height: 180, controlCount: 1, imageAvailable: false,
    }, payload), 200);
    expect(() => receiveFrame(unexpectedImageHost, executorFrame("consent_image", 4, attribution, {
      promptId, mediaType: "image/png",
    }, pngPayload()), 180)).toThrow("capture_protocol_failed");
    const denied = noImageHost.decideConsent({
      promptId, bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "r1",
    });
    expect(denied.metadata).toMatchObject({ intent: "none", certainty: "uncertain", controlRef: null });
    receiveFrame(noImageHost, executorFrame("consent_action_result", 4, attribution, {
      promptId, requiredIntent: "reject_all", outcome: "not_applied", causeCode: "consent_decision_unconfirmed",
    }), 180);
    receiveFrame(noImageHost, executorFrame("checkpoint_complete", 5, attribution, {
      status: "incomplete", causeCode: "consent_decision_unconfirmed", counts: sourceCounts({ consent: 1 }),
      sourceCoverage: sourceCoverage({ consent: { status: "incomplete", causeCode: "consent_decision_unconfirmed" } }),
    }), 190);
    expect(noImageHost.checkpointOutcomes()[0]).toMatchObject({
      status: "incomplete", causeCode: "consent_decision_unconfirmed",
      incompleteSources: expect.arrayContaining(["consent", ...UNSUPPORTED_SOURCES]),
    });
  });

  it("rejects extra decision fields, malformed enums, and unbounded control references", () => {
    const host = readyCheckpointHost("reject", 0);
    const attribution = ATTRIBUTIONS[0]!;
    const promptId = "44444444-4444-4444-8444-444444444444";
    const promptPayload = consentPromptPayload();
    receiveFrame(host, executorFrame("budget_reserve", 2, attribution, {
      byteLength: promptPayload.byteLength, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    receiveFrame(host, executorFrame("consent_prompt", 3, attribution, {
      promptId, requiredIntent: "reject_all", width: 320, height: 180, controlCount: 1, imageAvailable: true,
    }, promptPayload), 200);
    receiveFrame(host, executorFrame("budget_reserve", 4, attribution, {
      byteLength: 8, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    receiveFrame(host, executorFrame("consent_image", 5, attribution, {
      promptId, mediaType: "image/png",
    }, pngPayload()), 180);

    const decision = {
      promptId, bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "r1",
    };
    expect(() => host.decideConsent({ ...decision, rawLabel: "not allowed" } as never))
      .toThrow("consent_decision_invalid");
    expect(() => host.decideConsent({ ...decision, intent: "click_anything" } as never))
      .toThrow("consent_decision_invalid");
    expect(() => host.decideConsent({ ...decision, controlRef: "raw selector with spaces" } as never))
      .toThrow("consent_decision_invalid");
    const emitted = host.decideConsent(decision as never);
    expect(Object.keys(emitted.metadata).sort()).toEqual([
      "bannerStatus", "certainty", "controlRef", "intent", "promptId",
    ]);
  });

  it("rejects consent payload fields and values outside the bounded sanitized-control schema", () => {
    const validControl = { controlRef: "r1", role: "button", name: "Reject all", visible: true, enabled: true };
    const invalidPayloads = [
      consentPromptPayload([validControl], { bannerStatus: "confirmed" }),
      consentPromptPayload([{ ...validControl, domId: "consent-button" }]),
      consentPromptPayload([{ ...validControl, role: "textbox" }]),
      consentPromptPayload([{ ...validControl, visible: false }]),
      consentPromptPayload([{ ...validControl, name: "Help: https://example.org" }]),
      consentPromptPayload([{ ...validControl, name: "Contact me: person@example.org" }]),
      consentPromptPayload([{ ...validControl, name: "Contact K@x.co" }]),
      consentPromptPayload([{ ...validControl, name: "Contact a@b..co" }]),
      consentPromptPayload([{ ...validControl, name: "Call +1 415 555 0199" }]),
      consentPromptPayload([{ ...validControl, name: "Server 192.0.2.10" }]),
      consentPromptPayload([{ ...validControl, name: "Bearer token abc123" }]),
      consentPromptPayload([{ ...validControl, name: "Customer: Eduardo Fernandez" }]),
      consentPromptPayload([{ ...validControl, name: `x${"a".repeat(128)}` }]),
      consentPromptPayload([{ ...validControl, name: "Your current account preference 12345" }]),
      consentPromptPayload(Array.from({ length: 17 }, (_value, index) => ({
        ...validControl, controlRef: `r${index}`,
      }))),
      consentPromptPayload([{ ...validControl, name: ` ${validControl.name} ` }]),
      consentPromptPayload([{ ...validControl, controlRef: "duplicate", name: "One" },
        { ...validControl, controlRef: "duplicate", name: "Two" }]),
    ];
    for (const payload of invalidPayloads) {
      const host = readyCheckpointHost("reject", 0);
      const attribution = ATTRIBUTIONS[0]!;
      receiveFrame(host, executorFrame("budget_reserve", 2, attribution, {
        byteLength: payload.byteLength, purpose: "captured_evidence",
      }), 180);
      host.grantBudget(true);
      expect(() => receiveFrame(host, executorFrame("consent_prompt", 3, attribution, {
        promptId: "44444444-4444-4444-8444-444444444444", requiredIntent: "reject_all",
        width: 320, height: 180, controlCount: JSON.parse(payload.toString("utf8")).controls.length, imageAvailable: false,
      }, payload), 200)).toThrow("capture_protocol_failed");
    }
    const canary = "person@example.org";
    const canaryPayload = consentPromptPayload([{ ...validControl, name: `Contact ${canary}` }]);
    const canaryHost = readyCheckpointHost("reject", 0);
    receiveFrame(canaryHost, executorFrame("budget_reserve", 2, ATTRIBUTIONS[0]!, {
      byteLength: canaryPayload.byteLength, purpose: "captured_evidence",
    }), 180);
    canaryHost.grantBudget(true);
    try {
      receiveFrame(canaryHost, executorFrame("consent_prompt", 3, ATTRIBUTIONS[0]!, {
        promptId: "44444444-4444-4444-8444-444444444444", requiredIntent: "reject_all",
        width: 320, height: 180, controlCount: 1, imageAvailable: false,
      }, canaryPayload), 200);
      throw new Error("expected sanitized schema rejection");
    } catch (error) {
      expect((error as Error).message).toBe("capture_protocol_failed");
      expect((error as Error).message).not.toContain(canary);
    }

    const nearMatchPayload = consentPromptPayload([{ ...validControl, name: "Reference a@b.c1de" }]);
    const nearMatchHost = readyCheckpointHost("reject", 0);
    receiveFrame(nearMatchHost, executorFrame("budget_reserve", 2, ATTRIBUTIONS[0]!, {
      byteLength: nearMatchPayload.byteLength, purpose: "captured_evidence",
    }), 180);
    nearMatchHost.grantBudget(true);
    expect(receiveFrame(nearMatchHost, executorFrame("consent_prompt", 3, ATTRIBUTIONS[0]!, {
      promptId: "44444444-4444-4444-8444-444444444444", requiredIntent: "reject_all",
      width: 320, height: 180, controlCount: 1, imageAvailable: false,
    }, nearMatchPayload), 200).status).toBe("consent_prompt");
  });

  it("keeps numeric labels below the phone-like boundary and rejects longer digit sequences", () => {
    const validControl = { controlRef: "r1", role: "button", name: "Reference 123456", visible: true, enabled: true };
    const payload = consentPromptPayload([validControl]);
    const host = readyCheckpointHost("reject", 0);
    receiveFrame(host, executorFrame("budget_reserve", 2, ATTRIBUTIONS[0]!, {
      byteLength: payload.byteLength, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    expect(receiveFrame(host, executorFrame("consent_prompt", 3, ATTRIBUTIONS[0]!, {
      promptId: "44444444-4444-4444-8444-444444444444", requiredIntent: "reject_all",
      width: 320, height: 180, controlCount: 1, imageAvailable: false,
    }, payload), 200).status).toBe("consent_prompt");

    const phoneLikePayload = consentPromptPayload([{ ...validControl, name: "Reference 1234567" }]);
    const phoneLikeHost = readyCheckpointHost("reject", 0);
    receiveFrame(phoneLikeHost, executorFrame("budget_reserve", 2, ATTRIBUTIONS[0]!, {
      byteLength: phoneLikePayload.byteLength, purpose: "captured_evidence",
    }), 180);
    phoneLikeHost.grantBudget(true);
    expect(() => receiveFrame(phoneLikeHost, executorFrame("consent_prompt", 3, ATTRIBUTIONS[0]!, {
      promptId: "44444444-4444-4444-8444-444444444444", requiredIntent: "reject_all",
      width: 320, height: 180, controlCount: 1, imageAvailable: false,
    }, phoneLikePayload), 200)).toThrow("capture_protocol_failed");
  });

  it("does not authorize an intent that conflicts with the active checkpoint", () => {
    const host = readyCheckpointHost("reject", 0);
    const attribution = ATTRIBUTIONS[0]!;
    const promptId = "44444444-4444-4444-8444-444444444444";
    const payload = consentPromptPayload();
    receiveFrame(host, executorFrame("budget_reserve", 2, attribution, {
      byteLength: payload.byteLength, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    const mismatch = receiveFrame(host, executorFrame("consent_prompt", 3, attribution, {
      promptId, requiredIntent: "accept_all", width: 320, height: 180, controlCount: 1, imageAvailable: false,
    }, payload), 200);
    expect(mismatch.status).toBe("consent_action_mismatch");
    if (mismatch.status !== "consent_action_mismatch") throw new Error("expected consent action mismatch");
    expect(mismatch.reply.metadata).toMatchObject({ intent: "none", certainty: "uncertain", controlRef: null });
    receiveFrame(host, executorFrame("checkpoint_complete", 4, attribution, {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
      sourceCoverage: sourceCoverage({ consent: { status: "incomplete", causeCode: "capture_observation_incomplete" } }),
    }), 190);
    expect(host.checkpointOutcomes()[0]).toMatchObject({
      status: "incomplete", causeCode: "capture_observation_incomplete",
      incompleteSources: expect.arrayContaining(["consent", ...UNSUPPORTED_SOURCES]),
    });
    expect(() => host.captureCheckpoint(1)).toThrow("capture_checkpoint_invalid");
  });

  it.each([
    ["accept_withdraw", 2, "withdraw"],
    ["reject", 0, "accept_all"],
  ] as const)("does not authorize %s checkpoint %i to perform %s", (branch, checkpointIndex, intent) => {
    const host = readyCheckpointHost(branch, checkpointIndex);
    const attribution = ATTRIBUTIONS[checkpointIndex]!;
    const promptId = "44444444-4444-4444-8444-444444444444";
    const payload = consentPromptPayload();
    const startSequence = checkpointIndex - (branch === "reject" ? 0 : 2);
    const reserveSequence = startSequence + 2;
    receiveFrame(host, executorFrame("budget_reserve", reserveSequence, attribution, {
      byteLength: payload.byteLength, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    const result = receiveFrame(host, executorFrame("consent_prompt", reserveSequence + 1, attribution, {
      promptId, requiredIntent: intent, width: 320, height: 180, controlCount: 1, imageAvailable: false,
    }, payload), 200);
    expect(result.status).toBe("consent_action_mismatch");
    if (result.status !== "consent_action_mismatch") throw new Error("expected consent action mismatch");
    expect(result.reply.metadata).toMatchObject({ intent: "none", certainty: "uncertain", controlRef: null });
    receiveFrame(host, executorFrame("checkpoint_complete", reserveSequence + 2, attribution, {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
      sourceCoverage: sourceCoverage({ consent: { status: "incomplete", causeCode: "capture_observation_incomplete" } }),
    }), 190);
    expect(host.checkpointOutcomes().at(-1)).toMatchObject({
      status: "incomplete", causeCode: "capture_observation_incomplete",
      incompleteSources: expect.arrayContaining(["consent", ...UNSUPPORTED_SOURCES]),
    });
    expect(() => host.captureCheckpoint(checkpointIndex + 1)).toThrow("capture_checkpoint_invalid");
  });

  it("accepts one correlated acceptance action at checkpoint 2 and one withdrawal at checkpoint 4", () => {
    const host = readyCheckpointHost("accept_withdraw", 2);
    performAuthorizedAction(host, 2, "accept_all", 2);
    expect(host.checkpointOutcomes().at(-1)?.acceptedCounts.consent).toBe(1);
    host.captureCheckpoint(3);
    receiveFrame(host, executorFrame("checkpoint_complete", 8, ATTRIBUTIONS[3]!, {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
      sourceCoverage: sourceCoverage(),
    }), 190);
    host.captureCheckpoint(4);
    performAuthorizedAction(host, 4, "withdraw", 9);
    expect(host.checkpointOutcomes().at(-1)?.acceptedCounts.consent).toBe(1);
    expect(host.captureCheckpoint(5).metadata.checkpointIndex).toBe(5);
  });

  it("turns an unlisted control reference into a safe no-action decision", () => {
    const host = readyCheckpointHost("reject", 0);
    const attribution = ATTRIBUTIONS[0]!;
    const promptId = "44444444-4444-4444-8444-444444444444";
    const payload = consentPromptPayload();
    receiveFrame(host, executorFrame("budget_reserve", 2, attribution, {
      byteLength: payload.byteLength, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    receiveFrame(host, executorFrame("consent_prompt", 3, attribution, {
      promptId, requiredIntent: "reject_all", width: 320, height: 180, controlCount: 1, imageAvailable: false,
    }, payload), 200);
    const decision = host.decideConsent({
      promptId, bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "stale-ref",
    });
    expect(decision.metadata).toMatchObject({ intent: "none", certainty: "uncertain", controlRef: null });
  });

  it("stops a branch after unresolved consent without faking later checkpoint attribution", () => {
    const host = readyCheckpointHost("reject", 0);
    const attribution = ATTRIBUTIONS[0]!;
    const promptId = "44444444-4444-4444-8444-444444444444";
    const promptPayload = consentPromptPayload([]);
    receiveFrame(host, executorFrame("budget_reserve", 2, attribution, {
      byteLength: promptPayload.byteLength, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    receiveFrame(host, executorFrame("consent_prompt", 3, attribution, {
      promptId, requiredIntent: "reject_all", width: 320, height: 180, controlCount: 0, imageAvailable: false,
    }, promptPayload), 200);
    host.decideConsent({
      promptId, bannerStatus: "not_found", intent: "none", certainty: "uncertain", controlRef: null,
    });
    receiveFrame(host, executorFrame("consent_action_result", 4, attribution, {
      promptId, requiredIntent: "reject_all", outcome: "not_applied", causeCode: "consent_decision_unconfirmed",
    }), 180);
    receiveFrame(host, executorFrame("checkpoint_complete", 5, attribution, {
      status: "incomplete", causeCode: "consent_decision_unconfirmed", counts: sourceCounts({ consent: 1 }),
      sourceCoverage: sourceCoverage({ consent: { status: "incomplete", causeCode: "consent_decision_unconfirmed" } }),
    }), 190);
    expect(() => host.captureCheckpoint(1)).toThrow("capture_checkpoint_invalid");
    expect(host.close().kind).toBe("close");
  });

  it("requires one correlated reject action result and only applied enables checkpoint 1", () => {
    const host = readyCheckpointHost("reject", 0);
    const attribution = ATTRIBUTIONS[0]!;
    const promptId = "44444444-4444-4444-8444-444444444444";
    const promptPayload = consentPromptPayload();
    receiveFrame(host, executorFrame("budget_reserve", 2, attribution, {
      byteLength: promptPayload.byteLength, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    receiveFrame(host, executorFrame("consent_prompt", 3, attribution, {
      promptId, requiredIntent: "reject_all", width: 320, height: 180, controlCount: 1, imageAvailable: true,
    }, promptPayload), 200);
    receiveFrame(host, executorFrame("budget_reserve", 4, attribution, {
      byteLength: 8, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    receiveFrame(host, executorFrame("consent_image", 5, attribution, {
      promptId, mediaType: "image/png",
    }, pngPayload()), 180);
    host.decideConsent({
      promptId, bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "r1",
    });

    const result = executorFrame("consent_action_result", 6, attribution, {
      promptId, requiredIntent: "reject_all", outcome: "applied", causeCode: null,
    });
    expect(receiveFrame(host, result, 180)).toMatchObject({ status: "consent_action_result" });
    const complete = executorFrame("checkpoint_complete", 7, attribution, {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts({ consent: 1 }),
      sourceCoverage: sourceCoverage({ consent: { status: "complete", causeCode: null } }),
    });
    receiveFrame(host, complete, 190);
    expect(host.checkpointOutcomes()[0]?.acceptedCounts.consent).toBe(1);
    expect(host.captureCheckpoint(1).metadata.checkpointIndex).toBe(1);
  });

  it("stops after a correlated non-applied result and rejects missing, duplicate, or mismatched results", () => {
    const host = readyCheckpointHost("reject", 0);
    const attribution = ATTRIBUTIONS[0]!;
    const promptId = "44444444-4444-4444-8444-444444444444";
    const promptPayload = consentPromptPayload();
    receiveFrame(host, executorFrame("budget_reserve", 2, attribution, {
      byteLength: promptPayload.byteLength, purpose: "captured_evidence",
    }), 180);
    host.grantBudget(true);
    receiveFrame(host, executorFrame("consent_prompt", 3, attribution, {
      promptId, requiredIntent: "reject_all", width: 320, height: 180, controlCount: 1, imageAvailable: false,
    }, promptPayload), 200);
    host.decideConsent({
      promptId, bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "r1",
    });
    const mismatched = executorFrame("consent_action_result", 4, attribution, {
      promptId: "55555555-5555-4555-8555-555555555555", requiredIntent: "reject_all",
      outcome: "not_applied", causeCode: "consent_control_stale",
    });
    expect(host.authorizeIncomingHeader(headerOf(mismatched), 180)).toBe(false);

    // A checkpoint cannot close while its prompt still requires an action result.
    const actionHost = readyCheckpointHost("reject", 0);
    const noActionId = "44444444-4444-4444-8444-444444444444";
    const actionPayload = consentPromptPayload();
    receiveFrame(actionHost, executorFrame("budget_reserve", 2, attribution, {
      byteLength: actionPayload.byteLength, purpose: "captured_evidence",
    }), 180);
    actionHost.grantBudget(true);
    receiveFrame(actionHost, executorFrame("consent_prompt", 3, attribution, {
      promptId: noActionId, requiredIntent: "reject_all", width: 320, height: 180, controlCount: 1, imageAvailable: false,
    }, actionPayload), 200);
    actionHost.decideConsent({
      promptId: noActionId, bannerStatus: "not_found", intent: "none", certainty: "uncertain", controlRef: null,
    });
    expect(actionHost.authorizeIncomingHeader(headerOf(executorFrame("checkpoint_complete", 4, attribution, {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
      sourceCoverage: sourceCoverage(),
    })), 190)).toBe(false);

    const nonAppliedHost = readyCheckpointHost("reject", 0);
    const nonAppliedId = "66666666-6666-4666-8666-666666666666";
    receiveFrame(nonAppliedHost, executorFrame("budget_reserve", 2, attribution, {
      byteLength: actionPayload.byteLength, purpose: "captured_evidence",
    }), 180);
    nonAppliedHost.grantBudget(true);
    receiveFrame(nonAppliedHost, executorFrame("consent_prompt", 3, attribution, {
      promptId: nonAppliedId, requiredIntent: "reject_all", width: 320, height: 180, controlCount: 1, imageAvailable: false,
    }, actionPayload), 200);
    nonAppliedHost.decideConsent({
      promptId: nonAppliedId, bannerStatus: "not_found", intent: "none", certainty: "uncertain", controlRef: null,
    });
    receiveFrame(nonAppliedHost, executorFrame("consent_action_result", 4, attribution, {
      promptId: nonAppliedId, requiredIntent: "reject_all", outcome: "not_applied", causeCode: "consent_control_stale",
    }), 180);
    receiveFrame(nonAppliedHost, executorFrame("checkpoint_complete", 5, attribution, {
      status: "incomplete", causeCode: "consent_control_stale", counts: sourceCounts({ consent: 1 }),
      sourceCoverage: sourceCoverage({ consent: { status: "incomplete", causeCode: "consent_control_stale" } }),
    }), 190);
    expect(() => nonAppliedHost.captureCheckpoint(1)).toThrow("capture_checkpoint_invalid");

    const causeMismatchHost = readyCheckpointHost("reject", 0);
    const mismatchPromptId = "77777777-7777-4777-8777-777777777777";
    receiveFrame(causeMismatchHost, executorFrame("budget_reserve", 2, attribution, {
      byteLength: actionPayload.byteLength, purpose: "captured_evidence",
    }), 180);
    causeMismatchHost.grantBudget(true);
    receiveFrame(causeMismatchHost, executorFrame("consent_prompt", 3, attribution, {
      promptId: mismatchPromptId, requiredIntent: "reject_all", width: 320, height: 180,
      controlCount: 1, imageAvailable: false,
    }, actionPayload), 200);
    causeMismatchHost.decideConsent({
      promptId: mismatchPromptId, bannerStatus: "not_found", intent: "none", certainty: "uncertain", controlRef: null,
    });
    receiveFrame(causeMismatchHost, executorFrame("consent_action_result", 4, attribution, {
      promptId: mismatchPromptId, requiredIntent: "reject_all", outcome: "not_applied", causeCode: "consent_control_stale",
    }), 180);
    const wrongCauseCompletion = executorFrame("checkpoint_complete", 5, attribution, {
      status: "incomplete", causeCode: "consent_control_stale", counts: sourceCounts({ consent: 1 }),
      sourceCoverage: sourceCoverage({ consent: { status: "incomplete", causeCode: "capture_observation_incomplete" } }),
    });
    expect(causeMismatchHost.authorizeIncomingHeader(headerOf(wrongCauseCompletion), 190)).toBe(false);
  });

  it("rejects replayed sequence, crossed identity, wrong attribution and counts", () => {
    const host = readyCheckpointHost("reject", 0);
    const attribution = ATTRIBUTIONS[0]!;
    const wrongIdentity = { ...executorFrame("checkpoint_complete", 2, attribution, {
      status: "complete", causeCode: null, counts: sourceCounts(),
    }), identity: { ...IDENTITY, requestId: "55555555-5555-4555-8555-555555555555" } };
    expect(() => receiveFrame(host, wrongIdentity, 190)).toThrow("capture_protocol_failed");

    const second = readyCheckpointHost("reject", 0);
    const wrongAttribution = executorFrame("checkpoint_complete", 2, ATTRIBUTIONS[1]!, {
      status: "complete", causeCode: null, counts: sourceCounts(),
    });
    expect(() => receiveFrame(second, wrongAttribution, 190)).toThrow("capture_protocol_failed");

    const third = readyCheckpointHost("reject", 0);
    const wrongCounts = executorFrame("checkpoint_complete", 2, attribution, {
      status: "complete", causeCode: null, counts: sourceCounts({ network: 1 }),
    });
    expect(() => receiveFrame(third, wrongCounts, 190)).toThrow("capture_protocol_failed");
  });

  it("requires matching pending reserve and consumes exactly one grant for one payload", () => {
    const host = readyCheckpointHost("reject", 0);
    const attribution = ATTRIBUTIONS[0]!;
    const payloadFact = executorFrame("checkpoint_fact", 2, attribution,
      { source: "network", factSequence: 1 }, Buffer.from("{}"));
    expect(() => receiveFrame(host, payloadFact, 160)).toThrow("capture_protocol_failed");
    expect(() => host.grantBudget(true)).toThrow("budget_grant_invalid");

    const second = readyCheckpointHost("reject", 0);
    receiveFrame(second, executorFrame("budget_reserve", 2, attribution, {
      byteLength: 2, purpose: "captured_evidence",
    }), 180);
    second.grantBudget(true);
    expect(() => receiveFrame(second, payloadFact, 160)).toThrow("capture_protocol_failed");
  });

  it("shares frame, header and reserve caps across branch machines", () => {
    const budget = createPublicAuditCaptureExecutorHostTransportBudgetV2(IDENTITY.analysisId);
    const first = makeHost("reject", budget);
    first.start();
    for (let index = 0; index < PUBLIC_AUDIT_CAPTURE_EXECUTOR_FRAME_LIMIT_V2 - 1; index += 1) {
      expect(budget.recordFrame("executor_to_worker", "ready", 1)).toBe(true);
    }
    const second = makeHost("accept_withdraw", budget);
    expect(() => second.start()).toThrow("capture_protocol_failed");

    const headers = createPublicAuditCaptureExecutorHostTransportBudgetV2(IDENTITY.analysisId);
    for (let index = 0; index < PUBLIC_AUDIT_CAPTURE_EXECUTOR_CONTROL_HEADER_LIMIT_V2 / 4_096; index += 1) {
      expect(headers.recordFrame("worker_to_executor", "start", 4_096)).toBe(true);
    }
    expect(headers.recordFrame("executor_to_worker", "ready", 1)).toBe(false);

    const replay = readyHost("reject");
    expect(() => receiveFrame(replay, executorFrame("ready", 1, null, {}), 128)).toThrow("capture_protocol_failed");

    const reserves = createPublicAuditCaptureExecutorHostTransportBudgetV2(IDENTITY.analysisId);
    for (let index = 0; index < PUBLIC_AUDIT_CAPTURE_EXECUTOR_RESERVE_LIMIT_V2; index += 1) {
      expect(reserves.recordFrame("executor_to_worker", "budget_reserve", 1)).toBe(true);
    }
    expect(reserves.recordFrame("executor_to_worker", "budget_reserve", 1)).toBe(false);
  });

  it("admits the header before payload allocation and charges it only once", () => {
    const budget = createPublicAuditCaptureExecutorHostTransportBudgetV2(IDENTITY.analysisId);
    const host = makeHost("reject", budget);
    host.start();
    const ready = executorFrame("ready", 1, null, {});
    const readyHeader = headerOf(ready);
    expect(host.authorizeIncomingHeader(readyHeader, 128)).toBe(true);
    for (let index = 0; index < PUBLIC_AUDIT_CAPTURE_EXECUTOR_FRAME_LIMIT_V2 - 3; index += 1) {
      expect(budget.recordFrame("executor_to_worker", "ready", 1)).toBe(true);
    }
    expect(host.receive(ready, 128)).toEqual({ status: "accepted" });
    expect(host.captureCheckpoint(0).kind).toBe("capture_checkpoint");
  });

  it("rejects a reserve header before payload admission and before issuing a grant", () => {
    const budget = createPublicAuditCaptureExecutorHostTransportBudgetV2(IDENTITY.analysisId);
    const host = makeHost("reject", budget);
    host.start();
    receiveFrame(host, executorFrame("ready", 1, null, {}), 128);
    host.captureCheckpoint(0);
    for (let index = 0; index < PUBLIC_AUDIT_CAPTURE_EXECUTOR_RESERVE_LIMIT_V2; index += 1) {
      expect(budget.recordFrame("executor_to_worker", "budget_reserve", 1)).toBe(true);
    }
    const reserve = executorFrame("budget_reserve", 2, ATTRIBUTIONS[0]!, {
      byteLength: 2, purpose: "captured_evidence",
    });
    expect(host.authorizeIncomingHeader(headerOf(reserve), 180)).toBe(false);
    expect(() => host.grantBudget(true)).toThrow("budget_grant_invalid");
  });

  it("rejects a large payload header in the wrong state before payload allocation", () => {
    const host = makeHost("reject");
    host.start();
    const header: PublicAuditCaptureFrameHeaderV2 = {
      protocolVersion: 2,
      kind: "checkpoint_fact",
      sequence: 1,
      payloadBytes: 524_288,
      identity: IDENTITY,
      attribution: ATTRIBUTIONS[0]!,
      metadata: { source: "network", factSequence: 1 },
    };
    expect(host.authorizeIncomingHeader(header, 200)).toBe(false);
    expect(() => host.grantBudget(true)).toThrow("budget_grant_invalid");
  });

  it("does not report success for EOF before close, nonzero exit, or unconfirmed cleanup", () => {
    const beforeClose = readyHost("reject");
    expect(beforeClose.completeProcess({ eofAtFrameBoundary: true, exitCode: 0, cleanupConfirmed: true }))
      .toBe("failed");

    const badExit = readyHost("reject");
    expect(() => badExit.close()).toThrow("capture_close_invalid");
    const unclean = readyHost("reject");
    unclean.abort();
    expect(unclean.completeProcess({ eofAtFrameBoundary: true, exitCode: 1, cleanupConfirmed: false }))
      .toBe("failed");
  });

  it("keeps close→closed→executor error failed and distinguishes a clean Worker abort", () => {
    const afterError = closedRejectHost();
    expect(receiveFrame(afterError, executorFrame("error", 4, null, {
      causeCode: "capture_protocol_failed",
    }), 150)).toEqual({ status: "executor_error" });
    expect(afterError.completeProcess({ eofAtFrameBoundary: true, exitCode: 0, cleanupConfirmed: true }))
      .toBe("failed");

    const afterAbort = closedRejectHost();
    afterAbort.abort("capture_timeout");
    expect(afterAbort.completeProcess({ eofAtFrameBoundary: true, exitCode: 0, cleanupConfirmed: true }))
      .toBe("aborted");
  });
});

function makeHost(
  branch: "reject" | "accept_withdraw",
  budget = createPublicAuditCaptureExecutorHostTransportBudgetV2(IDENTITY.analysisId),
): PublicAuditCaptureExecutorHostStateMachineV2 {
  return createPublicAuditCaptureExecutorHostStateMachineV2({
    identity: IDENTITY,
    ...TARGET,
    branch,
    transportBudget: budget,
  });
}

function readyHost(branch: "reject" | "accept_withdraw") {
  const host = makeHost(branch);
  host.start();
  receiveFrame(host, executorFrame("ready", 1, null, {}), 128);
  return host;
}

function closedRejectHost() {
  const host = makeHost("reject");
  host.start();
  receiveFrame(host, executorFrame("ready", 1, null, {}), 128);
  host.captureCheckpoint(0);
  receiveFrame(host, executorFrame("checkpoint_complete", 2, ATTRIBUTIONS[0]!, {
    status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
    sourceCoverage: sourceCoverage(),
  }), 190);
  host.close();
  receiveFrame(host, executorFrame("closed", 3, null, {}), 128);
  return host;
}

function readyCheckpointHost(branch: "reject" | "accept_withdraw", index: number) {
  const host = readyHost(branch);
  const firstIndex = branch === "reject" ? 0 : 2;
  let sequence = 2;
  for (let checkpointIndex = firstIndex; checkpointIndex < index; checkpointIndex += 1) {
    host.captureCheckpoint(checkpointIndex);
    receiveFrame(host, executorFrame("checkpoint_complete", sequence++, ATTRIBUTIONS[checkpointIndex]!, {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
    }), 190);
  }
  host.captureCheckpoint(index);
  return host;
}

function performAuthorizedAction(
  host: PublicAuditCaptureExecutorHostStateMachineV2,
  checkpointIndex: 2 | 4,
  requiredIntent: "accept_all" | "withdraw",
  firstSequence: number,
): void {
  const attribution = ATTRIBUTIONS[checkpointIndex]!;
  const promptId = checkpointIndex === 2
    ? "88888888-8888-4888-8888-888888888888"
    : "99999999-9999-4999-8999-999999999999";
  const payload = consentPromptPayload([{
    controlRef: "a1", role: "button", name: requiredIntent === "accept_all" ? "Accept all" : "Withdraw consent",
    visible: true, enabled: true,
  }]);
  const image = pngPayload();
  receiveFrame(host, executorFrame("budget_reserve", firstSequence, attribution, {
    byteLength: payload.byteLength, purpose: "captured_evidence",
  }), 180);
  host.grantBudget(true);
  receiveFrame(host, executorFrame("consent_prompt", firstSequence + 1, attribution, {
    promptId, requiredIntent, width: 320, height: 180, controlCount: 1, imageAvailable: true,
  }, payload), 200);
  receiveFrame(host, executorFrame("budget_reserve", firstSequence + 2, attribution, {
    byteLength: image.byteLength, purpose: "captured_evidence",
  }), 180);
  host.grantBudget(true);
  receiveFrame(host, executorFrame("consent_image", firstSequence + 3, attribution, {
    promptId, mediaType: "image/png",
  }, image), 180);
  host.decideConsent({
    promptId, bannerStatus: "confirmed", intent: requiredIntent, certainty: "confirmed", controlRef: "a1",
  });
  receiveFrame(host, executorFrame("consent_action_result", firstSequence + 4, attribution, {
    promptId, requiredIntent, outcome: "applied", causeCode: null,
  }), 180);
  receiveFrame(host, executorFrame("checkpoint_complete", firstSequence + 5, attribution, {
    status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts({ consent: 1 }),
    sourceCoverage: sourceCoverage({ consent: { status: "complete", causeCode: null } }),
  }), 190);
}

function executorFrame(
  kind: PublicAuditCaptureFrameV2["kind"],
  sequence: number,
  attribution: PublicAuditCaptureFrameAttributionV2 | null,
  metadata: Record<string, unknown>,
  payload: Uint8Array = new Uint8Array(),
): PublicAuditCaptureFrameV2 {
  const completedMetadata = kind === "checkpoint_complete" && !Object.hasOwn(metadata, "sourceCoverage")
    ? {
      ...metadata,
      ...(metadata.status === "complete" ? { status: "incomplete", causeCode: "capture_observation_incomplete" } : {}),
      sourceCoverage: sourceCoverage(),
    }
    : metadata;
  return {
    protocolVersion: 2,
    kind,
    sequence,
    payloadBytes: payload.byteLength,
    identity: IDENTITY,
    attribution,
    metadata: completedMetadata,
    payload,
  };
}

function receiveFrame(
  host: PublicAuditCaptureExecutorHostStateMachineV2,
  frame: PublicAuditCaptureFrameV2,
  encodedHeaderBytes: number,
) {
  const header = headerOf(frame);
  if (!host.authorizeIncomingHeader(header, encodedHeaderBytes)) throw new Error("capture_protocol_failed");
  return host.receive(frame, encodedHeaderBytes);
}

function headerOf(frame: PublicAuditCaptureFrameV2) {
  return {
    protocolVersion: frame.protocolVersion, kind: frame.kind, sequence: frame.sequence,
    payloadBytes: frame.payloadBytes, identity: frame.identity, attribution: frame.attribution, metadata: frame.metadata,
  };
}

function sourceCounts(overrides: Partial<Record<(typeof SOURCES)[number], number>> = {}) {
  return Object.fromEntries(SOURCES.map((source) => [source, overrides[source] ?? 0])) as Record<typeof SOURCES[number], number>;
}

function sourceCoverage(
  overrides: Partial<Record<(typeof SOURCES)[number], { status: "complete" | "incomplete"; causeCode: string | null }>> = {},
) {
  return Object.fromEntries(SOURCES.map((source) => [source,
    overrides[source] ?? (UNSUPPORTED_SOURCES.includes(source as (typeof UNSUPPORTED_SOURCES)[number])
      ? { status: "incomplete", causeCode: "capture_observation_incomplete" }
      : { status: "complete", causeCode: null }),
  ])) as Record<typeof SOURCES[number], { status: "complete" | "incomplete"; causeCode: string | null }>;
}

const UNSUPPORTED_SOURCES = [
  "dns", "payload", "cookie", "storage", "websocket", "beacon", "iframe", "deferred_script", "form", "consent",
] as const;

function consentPromptPayload(
  controls: readonly Record<string, unknown>[] = [{
    controlRef: "r1", role: "button", name: "Reject all", visible: true, enabled: true,
  }],
  extra: Record<string, unknown> = {},
): Buffer {
  return Buffer.from(JSON.stringify({ schemaVersion: "public-audit-consent-prompt-v1", controls, ...extra }), "utf8");
}

function pngPayload(): Buffer {
  return Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
}
