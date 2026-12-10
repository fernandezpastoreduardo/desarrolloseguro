import { describe, expect, it, vi } from "vitest";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditCaptureSessionRejectionSelectionV1 } from "./public-audit-capture-session-protocol-v1.js";
import { executePublicAuditConsentRejectionActionV1 } from "./public-audit-consent-rejection-action-v1.js";

const selection: PublicAuditCaptureSessionRejectionSelectionV1 = {
  intent: "reject_optional",
  role: "button",
  label: "Reject optional cookies",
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
    { role: "button", text: "Reject optional cookies", states: { disabled: false } },
  ],
};

function pageWith(locatorOptions: { count?: number; visible?: boolean; enabled?: boolean; click?: () => Promise<void> } = {}) {
  const click = vi.fn(locatorOptions.click ?? (async () => undefined));
  return {
    page: {
      getByRole: vi.fn(() => ({
        count: async () => locatorOptions.count ?? 1,
        isVisible: async () => locatorOptions.visible ?? true,
        isEnabled: async () => locatorOptions.enabled ?? true,
        click,
      })),
    },
    click,
  };
}

describe("public audit consent rejection action v1", () => {
  it("revalidates the same visible, enabled role and label before one accessible click", async () => {
    const locator = pageWith();
    const refreshed = vi.fn(async () => capture);

    await expect(executePublicAuditConsentRejectionActionV1({
      page: locator.page,
      currentCapture: capture,
      selection,
      captureCurrent: refreshed,
      signal: new AbortController().signal,
    })).resolves.toEqual({ status: "applied", phase: "rejected", causeCode: null });
    expect(refreshed).toHaveBeenCalledOnce();
    expect(locator.page.getByRole).toHaveBeenCalledWith("button", { name: selection.label, exact: true });
    expect(locator.click).toHaveBeenCalledOnce();
  });

  it.each([
    ["stale node text", { ...capture, nodes: [{ role: "button", text: "Accept all", states: {} }] }, {}],
    ["ambiguous role and name", capture, { count: 2 }],
    ["hidden target", capture, { visible: false }],
    ["disabled target", capture, { enabled: false }],
  ])("fails closed for %s", async (_reason, refreshedCapture, locatorOptions) => {
    const locator = pageWith(locatorOptions);
    const result = await executePublicAuditConsentRejectionActionV1({
      page: locator.page,
      currentCapture: capture,
      selection,
      captureCurrent: async () => refreshedCapture as PublicAuditConsentUiCaptureV1,
      signal: new AbortController().signal,
    });

    expect(result.status).toBe("not_applied");
    expect(locator.click).not.toHaveBeenCalled();
  });

  it("does not click when cancelled and reports an uncertain outcome if click fails", async () => {
    const cancelled = new AbortController();
    cancelled.abort();
    const noClick = pageWith();
    await expect(executePublicAuditConsentRejectionActionV1({
      page: noClick.page,
      currentCapture: capture,
      selection,
      captureCurrent: async () => capture,
      signal: cancelled.signal,
    })).resolves.toMatchObject({ status: "not_applied", causeCode: "consent_action_cancelled" });
    expect(noClick.click).not.toHaveBeenCalled();

    const failedClick = pageWith({ click: async () => { throw new Error("playwright details must not escape"); } });
    await expect(executePublicAuditConsentRejectionActionV1({
      page: failedClick.page,
      currentCapture: capture,
      selection,
      captureCurrent: async () => capture,
      signal: new AbortController().signal,
    })).resolves.toMatchObject({ status: "uncertain", causeCode: "consent_action_outcome_uncertain" });
    expect(JSON.stringify(await executePublicAuditConsentRejectionActionV1({
      page: failedClick.page,
      currentCapture: capture,
      selection,
      captureCurrent: async () => capture,
      signal: new AbortController().signal,
    }))).not.toContain("playwright details");
  });
});
