import { describe, expect, it, vi } from "vitest";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import { executePublicAuditConsentWithdrawalActionV1 } from "./public-audit-consent-withdrawal-action-v1.js";

const selection = { intent: "withdraw" as const, role: "button" as const, label: "Withdraw consent", nodeIndex: 1 };
const capture: PublicAuditConsentUiCaptureV1 = {
  status: "complete", causeCode: null, phase: "accepted", viewport: { width: 1440, height: 900 },
  screenshot: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
  nodes: [
    { role: "dialog", text: "Cookie preferences", states: {} },
    { role: "button", text: "Withdraw consent", states: { disabled: false } },
  ],
};

function makePage(options: { count?: number; visible?: boolean; enabled?: boolean; click?: () => Promise<void> } = {}) {
  const click = vi.fn(options.click ?? (async () => undefined));
  return {
    page: { getByRole: vi.fn(() => ({
      count: async () => options.count ?? 1,
      isVisible: async () => options.visible ?? true,
      isEnabled: async () => options.enabled ?? true,
      click,
    })) },
    click,
  };
}

describe("public audit consent withdrawal action v1", () => {
  it("revalidates and clicks exactly one accessible control on the accepted capture", async () => {
    const page = makePage();
    await expect(executePublicAuditConsentWithdrawalActionV1({
      page: page.page, currentCapture: capture, selection, captureCurrent: async () => capture,
      signal: new AbortController().signal,
    })).resolves.toEqual({ status: "applied", causeCode: null });
    expect(page.page.getByRole).toHaveBeenCalledWith("button", { name: selection.label, exact: true });
    expect(page.click).toHaveBeenCalledOnce();
  });

  it.each([
    ["duplicate controls", { count: 2 }], ["hidden controls", { visible: false }], ["disabled controls", { enabled: false }],
  ])("fails closed for %s", async (_reason, options) => {
    const page = makePage(options);
    await expect(executePublicAuditConsentWithdrawalActionV1({
      page: page.page, currentCapture: capture, selection, captureCurrent: async () => capture,
      signal: new AbortController().signal,
    })).resolves.toMatchObject({ status: "not_applied" });
    expect(page.click).not.toHaveBeenCalled();
  });

  it("rejects stale, incomplete and wrong-phase captures without clicking", async () => {
    const page = makePage();
    await expect(executePublicAuditConsentWithdrawalActionV1({
      page: page.page, currentCapture: capture, selection,
      captureCurrent: async () => ({ ...capture, phase: "before_consent" }),
      signal: new AbortController().signal,
    })).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_control_stale" });
    await expect(executePublicAuditConsentWithdrawalActionV1({
      page: page.page, currentCapture: { ...capture, status: "incomplete", screenshot: null }, selection,
      captureCurrent: async () => capture, signal: new AbortController().signal,
    })).resolves.toMatchObject({ status: "not_applied" });
    await expect(executePublicAuditConsentWithdrawalActionV1({
      page: page.page, currentCapture: capture, selection: { ...selection, intent: "manage_preferences" } as never,
      captureCurrent: async () => capture, signal: new AbortController().signal,
    })).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_action_input_invalid" });
    expect(page.click).not.toHaveBeenCalled();
  });

  it("does not claim success when click outcome is uncertain", async () => {
    const page = makePage({ click: async () => { throw new Error("browser details"); } });
    await expect(executePublicAuditConsentWithdrawalActionV1({
      page: page.page, currentCapture: capture, selection, captureCurrent: async () => capture,
      signal: new AbortController().signal,
    })).resolves.toEqual({ status: "uncertain", causeCode: "consent_action_outcome_uncertain" });
    expect(page.click).toHaveBeenCalledOnce();
  });
});
