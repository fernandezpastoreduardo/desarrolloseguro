import { EventEmitter } from "node:events";
import type { BrowserContext, Page } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { executePublicAuditConsentControlActionV1 } from "./public-audit-consent-control-action-v1.js";
import { capturePublicAuditConsentUiV1, type PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditV2AfterObserveContext } from "./public-audit-v2-browser-observation.js";
import { ThirdPartyRequestTracker, type DiscardCounter } from "./public-audit-v2-browser-request-tracker.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";
import type { PublicAuditV2RejectControlMeasure } from "./public-audit-v2-consent-reject-visibility.js";

vi.mock("./public-audit-consent-ui-capture-v1.js", () => ({ capturePublicAuditConsentUiV1: vi.fn() }));
vi.mock("./public-audit-consent-control-action-v1.js", () => ({ executePublicAuditConsentControlActionV1: vi.fn() }));

// CUB2 (bandera DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED): con la bandera encendida el paso de rechazo mide los
// botones candidatos y descarta los no visibles; con la bandera apagada la captura y la decisión son las de main.

const VIEWPORT = { width: 800, height: 600 };
const VISIBLE: PublicAuditV2RejectControlMeasure = {
  box: { x: 100, y: 500, width: 120, height: 40 },
  opacity: 1,
  visibility: "visible",
  centerCovered: false,
};
const HIDDEN: PublicAuditV2RejectControlMeasure = { ...VISIBLE, opacity: 0 };

function capture(nodes: PublicAuditConsentUiCaptureV1["nodes"]): PublicAuditConsentUiCaptureV1 {
  return { status: "complete", causeCode: null, phase: "before_consent", viewport: VIEWPORT, screenshot: null, nodes };
}

function harness() {
  const page = new EventEmitter();
  Object.assign(page, { frames: () => [], waitForTimeout: async () => undefined, url: () => "https://fixture.example.net/" });
  const counter: DiscardCounter = { discardedEntries: 0, unreadEntries: 0 };
  const tracker = new ThirdPartyRequestTracker("fixture.example.net", counter);
  tracker.attach(page as unknown as Page);
  const session = { send: vi.fn(async () => ({ nodes: [] })), detach: vi.fn(async () => undefined) };
  const browserContext = {
    newCDPSession: vi.fn(async () => session),
    cookies: vi.fn(async () => []),
  };
  const context: PublicAuditV2AfterObserveContext = {
    page: page as unknown as Page,
    context: browserContext as unknown as BrowserContext,
    tracker,
    counter,
    signal: new AbortController().signal,
    remainingMs: 60_000,
  };
  return { context };
}

describe("paso de rechazo con el localizador V2 (CUB2)", () => {
  beforeEach(() => {
    vi.mocked(capturePublicAuditConsentUiV1).mockReset();
    vi.mocked(executePublicAuditConsentControlActionV1).mockReset();
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_stale" });
  });

  it("con la bandera encendida elige el único botón visible y descarta el oculto del mismo mecanismo", async () => {
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture([
      { role: "button", text: "Rechazar todo", states: {}, measure: VISIBLE, mechanismKey: "cmp" },
      { role: "button", text: "Rechazar todo", states: {}, measure: HIDDEN, mechanismKey: "cmp" },
    ]));

    const result = await createPublicAuditV2RejectAfterObserve(undefined, vi.fn(), { consentLocatorV2: true })(harness().context);

    expect(result).toEqual({ status: "click_not_applied", causeCode: "consent_control_stale" });
    expect(executePublicAuditConsentControlActionV1).toHaveBeenCalledWith(expect.objectContaining({
      selection: expect.objectContaining({ nodeIndex: 0 }),
    }));
  });

  it("con la bandera encendida pide la medición de los controles a la captura", async () => {
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture([]));

    await createPublicAuditV2RejectAfterObserve(undefined, vi.fn(), { consentLocatorV2: true })(harness().context);

    expect(vi.mocked(capturePublicAuditConsentUiV1).mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      measureControls: expect.objectContaining({ select: expect.any(Function) }),
    }));
  });

  it("con la bandera apagada no pide medición y no mira la visibilidad medida", async () => {
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture([
      { role: "button", text: "Rechazar todo", states: {}, measure: VISIBLE, mechanismKey: "cmp" },
      { role: "button", text: "Rechazar todo", states: {}, measure: HIDDEN, mechanismKey: "cmp" },
    ]));

    const result = await createPublicAuditV2RejectAfterObserve(undefined, vi.fn())(harness().context);

    expect(result).toEqual({ status: "control_not_found" });
    const options = vi.mocked(capturePublicAuditConsentUiV1).mock.calls[0]?.[0] ?? {};
    expect(Object.hasOwn(options, "measureControls")).toBe(false);
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
  });
});
