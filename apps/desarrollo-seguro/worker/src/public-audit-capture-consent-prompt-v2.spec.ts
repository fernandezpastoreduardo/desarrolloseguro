import { describe, expect, it, vi } from "vitest";
import { createPublicAuditCaptureConsentPromptV2 } from "./public-audit-capture-consent-prompt-v2.js";

const INPUT = {
  promptId: "123e4567-e89b-42d3-a456-426614174000",
  requiredIntent: "reject_all" as const,
  width: 1280,
  height: 720,
  candidates: [
    { role: "button" as const, name: "  Reject   all cookies ", visible: true, enabled: true },
    { role: "link" as const, name: "Privacy policy", visible: true, enabled: false },
  ],
  reserve: vi.fn(),
};

describe("createPublicAuditCaptureConsentPromptV2", () => {
  it("normalizes and projects only bounded visible accessible controls", () => {
    const result = createPublicAuditCaptureConsentPromptV2(INPUT);
    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.prompt).toEqual({
      schemaVersion: "public-audit-consent-prompt-v1",
      promptId: INPUT.promptId,
      requiredIntent: "reject_all",
      imageAvailable: false,
      width: 1280,
      height: 720,
      controls: [
        { controlRef: "c1", role: "button", name: "Reject all cookies", visible: true, enabled: true },
        { controlRef: "c2", role: "link", name: "Privacy policy", visible: true, enabled: false },
      ],
    });
    expect(result.resolveControl("c1")).toEqual({ role: "button", name: "Reject all cookies" });
    expect(result.resolveControl("c2")).toEqual({ role: "link", name: "Privacy policy" });
    expect(result.resolveControl("selector-from-page")).toBeNull();
  });

  it.each([
    ["reject_optional", "Reject optional cookies"],
    ["accept_all", "Accept all cookies"],
    ["withdraw", "Withdraw consent"],
  ] as const)("supports required intent %s only when a matching enabled action exists", (requiredIntent, actionName) => {
    const result = createPublicAuditCaptureConsentPromptV2({
      ...INPUT,
      requiredIntent,
      candidates: [
        { role: "button", name: actionName, visible: true, enabled: true },
        { role: "button", name: "Manage preferences", visible: true, enabled: true },
      ],
    });
    expect(result.status).toBe("ready");
    if (result.status === "ready") expect(result.prompt.requiredIntent).toBe(requiredIntent);
  });

  it.each([
    ["accept_all", "Reject all cookies"],
    ["withdraw", "Manage preferences"],
    ["reject_optional", "Accept optional cookies"],
  ] as const)("fails closed when no enabled control matches %s", (requiredIntent, actionName) => {
    expect(createPublicAuditCaptureConsentPromptV2({
      ...INPUT,
      requiredIntent,
      candidates: [{ role: "button", name: actionName, visible: true, enabled: true }],
    })).toEqual({ status: "incomplete", causeCode: "consent_capture_unavailable" });
  });

  it("omits hidden, unsupported, empty and direct-identifier names", () => {
    const result = createPublicAuditCaptureConsentPromptV2({ ...INPUT, candidates: [
      { role: "button", name: "Reject", visible: false, enabled: true },
      { role: "generic", name: "Reject cookies", visible: true, enabled: true },
      { role: "button", name: "", visible: true, enabled: true },
      { role: "button", name: "Contact jane@example.test", visible: true, enabled: true },
      { role: "button", name: "Reject all", visible: true, enabled: true },
    ] as never });
    expect(result.status).toBe("ready");
    if (result.status === "ready") {
      expect(result.prompt.controls).toHaveLength(1);
      expect(result.prompt.controls[0]?.name).toBe("Reject all");
      expect(result.resolveControl("c1")).toEqual({ role: "button", name: "Reject all" });
    }
  });

  it("does not expose URL, phone, IP or long-token labels", () => {
    const result = createPublicAuditCaptureConsentPromptV2({ ...INPUT, candidates: [
      { role: "button", name: "Help https://contact.test/path", visible: true, enabled: true },
      { role: "button", name: "Call +34 612 345 678", visible: true, enabled: true },
      { role: "button", name: "Server 192.0.2.1", visible: true, enabled: true },
      { role: "button", name: `Session ${"A".repeat(36)}`, visible: true, enabled: true },
      { role: "button", name: "Reject all cookies", visible: true, enabled: true },
    ] as never });
    expect(result.status).toBe("ready");
    if (result.status === "ready") expect(result.prompt.controls.map(({ name }) => name)).toEqual(["Reject all cookies"]);
  });

  it("fails closed rather than truncating an over-limit prompt", () => {
    const candidates = Array.from({ length: 17 }, (_, index) => ({
      role: "button" as const, name: `Control ${index}`, visible: true, enabled: true,
    }));
    expect(createPublicAuditCaptureConsentPromptV2({ ...INPUT, candidates })).toEqual({
      status: "incomplete", causeCode: "consent_prompt_control_limit",
    });
  });

  it("rejects control characters before reserving or constructing a prompt", () => {
    const reserve = vi.fn();
    const result = createPublicAuditCaptureConsentPromptV2({ ...INPUT, reserve, candidates: [
      { role: "button", name: "Reject\u0000 all", visible: true, enabled: true },
    ] as never });
    expect(result).toEqual({ status: "incomplete", causeCode: "consent_prompt_control_character" });
    expect(reserve).not.toHaveBeenCalled();
  });

  it("reserves estimated allocations in bounded chunks before returning prompt data", () => {
    const reserve = vi.fn();
    const result = createPublicAuditCaptureConsentPromptV2({ ...INPUT, reserve });
    expect(result.status).toBe("ready");
    expect(reserve).toHaveBeenCalledTimes(1);
    expect(reserve.mock.calls[0]?.[0]).toBeGreaterThan(0);
    expect(reserve.mock.calls[0]?.[0]).toBeLessThanOrEqual(512 * 1_024);
  });

  it("returns incomplete before constructing the output when the shared budget is exhausted", () => {
    const reserve = vi.fn(() => { throw new Error("capture_budget_exceeded"); });
    expect(createPublicAuditCaptureConsentPromptV2({ ...INPUT, reserve })).toEqual({
      status: "incomplete", causeCode: "capture_budget_exceeded",
    });
  });

  it("fails closed on a name above the per-control UTF-8 limit without truncation", () => {
    const longName = "é".repeat(65);
    const result = createPublicAuditCaptureConsentPromptV2({ ...INPUT, candidates: [
      { role: "button", name: longName, visible: true, enabled: true },
      ...Array.from({ length: 17 }, (_, index) => ({ role: "button", name: `Reject ${index} ${"x".repeat(110)}`, visible: true, enabled: true })),
      { role: "button", name: "Reject all", visible: true, enabled: true },
    ] as never });
    expect(result).toEqual({ status: "incomplete", causeCode: "consent_prompt_name_limit" });
  });

  it("rejects malformed schemas and never retains extra candidate properties", () => {
    expect(() => createPublicAuditCaptureConsentPromptV2({ ...INPUT, requiredIntent: "unknown" } as never))
      .toThrow("consent_prompt_invalid");
    expect(() => createPublicAuditCaptureConsentPromptV2({ ...INPUT, candidates: [{
      role: "button", name: "Reject", visible: true, enabled: true, selector: "#danger",
    }] } as never)).toThrow("consent_prompt_invalid");
  });
});
