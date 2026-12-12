import { describe, expect, it, vi } from "vitest";
import { authorizePublicAuditConsentRejectActionV2 } from "./public-audit-capture-consent-reject-action-v2.js";

const prompt = {
  schemaVersion: "public-audit-consent-prompt-v1" as const,
  promptId: "123e4567-e89b-42d3-a456-426614174000",
  requiredIntent: "reject_all" as const,
  imageAvailable: true,
  width: 800,
  height: 600,
  controls: [{ controlRef: "reject-1", role: "button" as const, name: "Reject all", visible: true as const, enabled: true }],
};
const decision = {
  promptId: prompt.promptId,
  bannerStatus: "confirmed" as const,
  intent: "reject_all" as const,
  certainty: "confirmed" as const,
  controlRef: "reject-1",
};

function setup(overrides: Partial<Parameters<typeof authorizePublicAuditConsentRejectActionV2>[0]> = {}) {
  const click = vi.fn(async () => "applied" as const);
  const controller = new AbortController();
  const options = {
    checkpointIndex: 0,
    prompt,
    decision,
    signal: controller.signal,
    deadlineAt: 100,
    now: () => 1,
    revalidateAndClick: click,
    ...overrides,
  };
  return { options, click, controller };
}

describe("authorizePublicAuditConsentRejectActionV2", () => {
  it("revalidates and asks for one click only for a confirmed reject intent", async () => {
    const { options, click } = setup();
    await expect(authorizePublicAuditConsentRejectActionV2(options)).resolves.toEqual({ status: "applied" });
    expect(click).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledWith({ controlRef: "reject-1", role: "button", name: "Reject all", expectedIntent: "reject_all", signal: options.signal, deadlineAt: 100 });
  });

  it.each([
    { bannerStatus: "ambiguous", certainty: "confirmed" },
    { bannerStatus: "confirmed", certainty: "uncertain" },
    { bannerStatus: "confirmed", certainty: "confirmed", intent: "accept_all" },
    { bannerStatus: "confirmed", certainty: "confirmed", controlRef: null },
  ])("fails closed for an unconfirmed or mismatched decision: %o", async (change) => {
    const { options, click } = setup({ decision: { ...decision, ...change } as never });
    await expect(authorizePublicAuditConsentRejectActionV2(options)).resolves.toMatchObject({ status: "not_applied" });
    expect(click).not.toHaveBeenCalled();
  });

  it("rejects a control outside the prompt and duplicate opaque references", async () => {
    const unknown = setup({ decision: { ...decision, controlRef: "other" } });
    await expect(authorizePublicAuditConsentRejectActionV2(unknown.options)).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_control_stale" });
    expect(unknown.click).not.toHaveBeenCalled();
    const duplicate = setup({ prompt: { ...prompt, controls: [...prompt.controls, { ...prompt.controls[0]!, name: "Different label" }] } });
    await expect(authorizePublicAuditConsentRejectActionV2(duplicate.options)).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_decision_invalid" });
    expect(duplicate.click).not.toHaveBeenCalled();
    const extra = setup({ prompt: { ...prompt, unexpected: "untrusted" } as never });
    await expect(authorizePublicAuditConsentRejectActionV2(extra.options)).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_decision_invalid" });
    expect(extra.click).not.toHaveBeenCalled();
  });

  it("does not click after cancellation or deadline", async () => {
    const cancelled = setup();
    cancelled.controller.abort();
    await expect(authorizePublicAuditConsentRejectActionV2(cancelled.options)).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_action_cancelled" });
    const expired = setup({ now: () => 100 });
    await expect(authorizePublicAuditConsentRejectActionV2(expired.options)).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_action_timeout" });
    expect(cancelled.click).not.toHaveBeenCalled();
    expect(expired.click).not.toHaveBeenCalled();
  });

  it("does not authorize an action when the prompt has no visual evidence", async () => {
    const { options, click } = setup({ prompt: { ...prompt, imageAvailable: false } });
    await expect(authorizePublicAuditConsentRejectActionV2(options)).resolves.toMatchObject({ status: "not_applied" });
    expect(click).not.toHaveBeenCalled();
  });

  it("preserves uncertain and infrastructure click outcomes without retry", async () => {
    const uncertain = setup({ revalidateAndClick: vi.fn(async () => "uncertain" as const) });
    await expect(authorizePublicAuditConsentRejectActionV2(uncertain.options)).resolves.toMatchObject({ status: "uncertain" });
    expect(uncertain.options.revalidateAndClick).toHaveBeenCalledTimes(1);
    const failed = setup({ revalidateAndClick: vi.fn(async () => "not_actionable" as const) });
    await expect(authorizePublicAuditConsentRejectActionV2(failed.options)).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_control_not_actionable" });
    expect(failed.options.revalidateAndClick).toHaveBeenCalledTimes(1);
    const mismatch = setup({ revalidateAndClick: vi.fn(async () => "semantic_mismatch" as const) });
    await expect(authorizePublicAuditConsentRejectActionV2(mismatch.options)).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_decision_invalid" });
    expect(mismatch.options.revalidateAndClick).toHaveBeenCalledTimes(1);
  });
});
