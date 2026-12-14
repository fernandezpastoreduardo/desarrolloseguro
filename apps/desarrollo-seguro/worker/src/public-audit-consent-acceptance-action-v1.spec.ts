import { describe, expect, it, vi } from "vitest";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import { executePublicAuditConsentAcceptanceActionV1 } from "./public-audit-consent-acceptance-action-v1.js";

const selection = {
  intent: "accept_all" as const,
  role: "button" as const,
  label: "Accept all cookies",
  nodeIndex: 1,
};
const capture: PublicAuditConsentUiCaptureV1 = {
  status: "complete",
  causeCode: null,
  phase: "before_consent",
  viewport: { width: 1440, height: 900 },
  screenshot: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
  nodes: [
    { role: "dialog", text: "Cookie preferences", states: {} },
    { role: "button", text: "Accept all cookies", states: { disabled: false } },
  ],
};

function pageWith(options: { count?: number; visible?: boolean; enabled?: boolean; click?: () => Promise<void> } = {}) {
  const click = vi.fn(options.click ?? (async () => undefined));
  return {
    page: {
      getByRole: vi.fn(() => ({
        count: async () => options.count ?? 1,
        isVisible: async () => options.visible ?? true,
        isEnabled: async () => options.enabled ?? true,
        click,
      })),
    },
    click,
  };
}

describe("public audit consent acceptance action v1", () => {
  it("revalidates the exact visible control and executes one accessible click", async () => {
    const locator = pageWith();
    const recapture = vi.fn(async () => capture);

    await expect(executePublicAuditConsentAcceptanceActionV1({
      page: locator.page,
      currentCapture: capture,
      selection,
      captureCurrent: recapture,
      signal: new AbortController().signal,
    })).resolves.toEqual({ status: "applied", phase: "accepted", causeCode: null });
    expect(recapture).toHaveBeenCalledOnce();
    expect(locator.page.getByRole).toHaveBeenCalledWith("button", { name: selection.label, exact: true });
    expect(locator.click).toHaveBeenCalledOnce();
  });

  it.each([
    ["duplicate controls", { count: 2 }],
    ["hidden controls", { visible: false }],
    ["disabled controls", { enabled: false }],
  ])("fails closed for %s", async (_reason, locatorOptions) => {
    const locator = pageWith(locatorOptions);
    const result = await executePublicAuditConsentAcceptanceActionV1({
      page: locator.page,
      currentCapture: capture,
      selection,
      captureCurrent: async () => capture,
      signal: new AbortController().signal,
    });
    expect(result).toMatchObject({ status: "not_applied" });
    expect(locator.click).not.toHaveBeenCalled();
  });

  it("rejects stale snapshot nodes, non acceptance intents, and cancellation", async () => {
    const locator = pageWith();
    await expect(executePublicAuditConsentAcceptanceActionV1({
      page: locator.page,
      currentCapture: capture,
      selection,
      captureCurrent: async () => ({ ...capture, nodes: [{ role: "button", text: "Reject all", states: {} }] }),
      signal: new AbortController().signal,
    })).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_control_stale" });

    const wrongIntent = { ...selection, intent: "reject_all" } as unknown as typeof selection;
    await expect(executePublicAuditConsentAcceptanceActionV1({
      page: locator.page,
      currentCapture: capture,
      selection: wrongIntent,
      captureCurrent: async () => capture,
      signal: new AbortController().signal,
    })).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_action_input_invalid" });

    const cancelled = new AbortController();
    cancelled.abort();
    await expect(executePublicAuditConsentAcceptanceActionV1({
      page: locator.page,
      currentCapture: capture,
      selection,
      captureCurrent: async () => capture,
      signal: cancelled.signal,
    })).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_action_cancelled" });
    expect(locator.click).not.toHaveBeenCalled();
  });

  it("rejects incomplete captures and reports recapture or post-click failures safely", async () => {
    const locator = pageWith();
    await expect(executePublicAuditConsentAcceptanceActionV1({
      page: locator.page,
      currentCapture: { ...capture, status: "incomplete", causeCode: "capture_budget_exceeded", screenshot: null },
      selection,
      captureCurrent: async () => capture,
      signal: new AbortController().signal,
    })).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_action_input_invalid" });

    await expect(executePublicAuditConsentAcceptanceActionV1({
      page: locator.page,
      currentCapture: capture,
      selection,
      captureCurrent: async () => { throw new Error("browser details"); },
      signal: new AbortController().signal,
    })).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_capture_unavailable" });

    const controller = new AbortController();
    const interruptedClick = pageWith({ click: async () => { controller.abort(); } });
    await expect(executePublicAuditConsentAcceptanceActionV1({
      page: interruptedClick.page,
      currentCapture: capture,
      selection,
      captureCurrent: async () => capture,
      signal: controller.signal,
    })).resolves.toEqual({ status: "uncertain", phase: "before_consent", causeCode: "consent_action_outcome_uncertain" });
  });

  it("reports an uncertain outcome when the click fails and does not expose the error", async () => {
    const locator = pageWith({ click: async () => { throw new Error("browser details"); } });
    const result = await executePublicAuditConsentAcceptanceActionV1({
      page: locator.page,
      currentCapture: capture,
      selection,
      captureCurrent: async () => capture,
      signal: new AbortController().signal,
    });
    expect(result).toEqual({ status: "uncertain", phase: "before_consent", causeCode: "consent_action_outcome_uncertain" });
    expect(JSON.stringify(result)).not.toContain("browser details");
  });
});
