import { describe, expect, it, vi } from "vitest";
import type { PublicAuditCaptureDockerExecutorBridgeV2 } from "./public-audit-capture-docker-executor-bridge-v2.js";
import type { PublicAuditCaptureUntrustedConsentPromptV1 } from "./public-audit-capture-executor-host-v2.js";
import type { PublicAuditLunaConsentDecisionV2 } from "./public-audit-luna-consent-decision-client-v2.js";
import { coordinatePublicAuditCaptureConsentDecisionV2 } from "./public-audit-capture-consent-decision-coordinator-v2.js";

const PROMPT: PublicAuditCaptureUntrustedConsentPromptV1 = {
  schemaVersion: "public-audit-consent-prompt-v1",
  promptId: "123e4567-e89b-42d3-a456-426614174000",
  requiredIntent: "reject_all",
  imageAvailable: true,
  width: 800,
  height: 600,
  controls: [{ controlRef: "c1", role: "button", name: "Reject all", visible: true, enabled: true }],
};
const PNG = [137, 80, 78, 71, 13, 10, 26, 10, 1];
const DECISION: PublicAuditLunaConsentDecisionV2 = {
  promptId: PROMPT.promptId,
  bannerStatus: "confirmed",
  intent: "reject_all",
  certainty: "confirmed",
  controlRef: "c1",
};

function harness(overrides: Record<string, unknown> = {}) {
  const image = Uint8Array.from(PNG);
  const receiveNext = vi.fn(async () => ({ kind: "consent_image", promptId: PROMPT.promptId, payload: image } as const));
  const decideConsent = vi.fn(async () => undefined);
  const abort = vi.fn(async () => undefined);
  const interpret = vi.fn(async () => DECISION);
  if (overrides.receivedEvent) receiveNext.mockResolvedValue(overrides.receivedEvent as never);
  const bridge = { receiveNext, decideConsent, abort } as unknown as PublicAuditCaptureDockerExecutorBridgeV2;
  const interpretOverride = overrides.interpret;
  const inputOverrides = { ...overrides };
  delete inputOverrides.interpret;
  delete inputOverrides.receivedEvent;
  const selectedInterpret = interpretOverride ?? interpret;
  return {
    bridge, receiveNext, decideConsent, abort, interpret: selectedInterpret, image,
    input: {
      bridge,
      prompt: PROMPT,
      client: { interpret: selectedInterpret },
      signal: new AbortController().signal,
      deadlineAt: 100,
      now: () => 1,
      ...inputOverrides,
    },
  };
}

describe("public audit capture consent decision coordinator V2", () => {
  it("pairs one image, invokes Luna once, sends a closed decision, then clears image bytes", async () => {
    const h = harness();
    await expect(coordinatePublicAuditCaptureConsentDecisionV2(h.input as never)).resolves.toEqual({ status: "decision_sent" });
    expect(h.receiveNext).toHaveBeenCalledTimes(1);
    expect(h.interpret).toHaveBeenCalledTimes(1);
    expect(h.interpret).toHaveBeenCalledWith(PROMPT, h.image, {
      signal: h.input.signal, deadlineAt: 100, now: h.input.now,
    });
    expect(h.decideConsent).toHaveBeenCalledWith(DECISION);
    expect([...h.image]).toEqual(new Array(h.image.length).fill(0));
    expect(h.abort).not.toHaveBeenCalled();
  });

  it("sends no action without requesting an image or calling Luna", async () => {
    const h = harness({ prompt: { ...PROMPT, imageAvailable: false } });
    await expect(coordinatePublicAuditCaptureConsentDecisionV2(h.input as never)).resolves.toEqual({
      status: "no_action_sent", causeCode: "image_unavailable",
    });
    expect(h.receiveNext).not.toHaveBeenCalled();
    expect(h.interpret).not.toHaveBeenCalled();
    expect(h.decideConsent).toHaveBeenCalledWith({
      promptId: PROMPT.promptId, bannerStatus: "ambiguous", intent: "none", certainty: "uncertain", controlRef: null,
    });
  });

  it("fails closed on a model error and clears the image before sending no action", async () => {
    const h = harness({ interpret: vi.fn(async () => { throw Object.assign(new Error("secret"), { code: "provider_http" }); }) });
    await expect(coordinatePublicAuditCaptureConsentDecisionV2(h.input as never)).resolves.toEqual({
      status: "no_action_sent", causeCode: "model_error",
    });
    expect(h.decideConsent).toHaveBeenCalledWith({
      promptId: PROMPT.promptId, bannerStatus: "ambiguous", intent: "none", certainty: "uncertain", controlRef: null,
    });
    expect([...h.image]).toEqual(new Array(h.image.length).fill(0));
  });

  it("fails closed if the image is not the unique image correlated to the prompt", async () => {
    const wrongImage = Uint8Array.from(PNG);
    const h = harness({ receivedEvent: { kind: "consent_image", promptId: "wrong", payload: wrongImage } });
    await expect(coordinatePublicAuditCaptureConsentDecisionV2(h.input as never))
      .rejects.toMatchObject({ code: "capture_protocol_failed" });
    expect(h.interpret).not.toHaveBeenCalled();
    expect(h.decideConsent).not.toHaveBeenCalled();
    expect(h.abort).toHaveBeenCalledWith("capture_protocol_failed");
    expect([...wrongImage]).toEqual(new Array(wrongImage.length).fill(0));
  });

  it("clears a transferred image when cancellation arrives with the image event", async () => {
    const h = harness();
    const controller = new AbortController();
    h.input.signal = controller.signal;
    h.bridge.receiveNext = vi.fn(async () => {
      controller.abort();
      return { kind: "consent_image" as const, promptId: PROMPT.promptId, payload: h.image };
    });
    await expect(coordinatePublicAuditCaptureConsentDecisionV2(h.input as never))
      .rejects.toMatchObject({ code: "capture_cancelled" });
    expect(h.abort).toHaveBeenCalledTimes(1);
    expect([...h.image]).toEqual(new Array(h.image.length).fill(0));
    expect(h.interpret).not.toHaveBeenCalled();
    expect(h.decideConsent).not.toHaveBeenCalled();
  });

  it("clears a transferred image when the deadline expires with the image event", async () => {
    const h = harness();
    h.input.now = vi.fn().mockReturnValueOnce(1).mockReturnValue(100);
    await expect(coordinatePublicAuditCaptureConsentDecisionV2(h.input as never))
      .rejects.toMatchObject({ code: "capture_timeout" });
    expect(h.abort).toHaveBeenCalledTimes(1);
    expect([...h.image]).toEqual(new Array(h.image.length).fill(0));
    expect(h.interpret).not.toHaveBeenCalled();
    expect(h.decideConsent).not.toHaveBeenCalled();
  });

  it("normalizes malformed or wrong-prompt model decisions to no action", async () => {
    const h = harness({ interpret: vi.fn(async () => ({ ...DECISION, promptId: "other", unexpected: "ignored" })) });
    await expect(coordinatePublicAuditCaptureConsentDecisionV2(h.input as never)).resolves.toMatchObject({
      status: "no_action_sent", causeCode: "model_error",
    });
    expect(h.decideConsent).toHaveBeenCalledWith({
      promptId: PROMPT.promptId, bannerStatus: "ambiguous", intent: "none", certainty: "uncertain", controlRef: null,
    });
  });

  it("keeps a valid not-found classification distinct from a model error", async () => {
    const h = harness({ interpret: vi.fn(async () => ({
      promptId: PROMPT.promptId, bannerStatus: "not_found", intent: "none", certainty: "uncertain", controlRef: null,
    })) });
    await expect(coordinatePublicAuditCaptureConsentDecisionV2(h.input as never)).resolves.toEqual({
      status: "no_action_sent", causeCode: "decision_unconfirmed",
    });
    expect(h.decideConsent).toHaveBeenCalledWith({
      promptId: PROMPT.promptId, bannerStatus: "ambiguous", intent: "none", certainty: "uncertain", controlRef: null,
    });
  });

  it.each([
    ["expired deadline", { deadlineAt: 1 }, "capture_timeout"],
    ["cancelled signal", { signal: alreadyAbortedSignal() }, "capture_cancelled"],
  ])("does not call Luna or send a decision for a %s", async (_label, overrides, code) => {
    const h = harness(overrides);
    await expect(coordinatePublicAuditCaptureConsentDecisionV2(h.input as never)).rejects.toMatchObject({ code });
    expect(h.receiveNext).not.toHaveBeenCalled();
    expect(h.interpret).not.toHaveBeenCalled();
    expect(h.decideConsent).not.toHaveBeenCalled();
    expect(h.abort).toHaveBeenCalledTimes(1);
  });
});

function alreadyAbortedSignal(): AbortSignal {
  const controller = new AbortController();
  controller.abort();
  return controller.signal;
}
