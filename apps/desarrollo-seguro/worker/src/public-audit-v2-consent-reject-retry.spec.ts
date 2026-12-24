import { EventEmitter } from "node:events";
import type { BrowserContext, Page } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { executePublicAuditConsentControlActionV1 } from "./public-audit-consent-control-action-v1.js";
import { capturePublicAuditConsentUiV1, type PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditV2AfterObserveContext } from "./public-audit-v2-browser-observation.js";
import { ThirdPartyRequestTracker, type DiscardCounter } from "./public-audit-v2-browser-request-tracker.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";

vi.mock("./public-audit-consent-ui-capture-v1.js", () => ({ capturePublicAuditConsentUiV1: vi.fn() }));
vi.mock("./public-audit-consent-control-action-v1.js", () => ({ executePublicAuditConsentControlActionV1: vi.fn() }));

/*
 * Recuperación acotada antes del clic (spec «Recuperación acotada antes del clic», 2026-12-24). Los reintentos son
 * deterministas: captura y localización se repiten sin clic; el retardo entre intentos se inyecta a 0 ms en las pruebas.
 */

const REJECT_NODE = { role: "button", text: "Rechazar todo", states: {} };
const NO_CONTROL_NODE = { role: "button", text: "Más información", states: {} };

function capture(overrides: Partial<PublicAuditConsentUiCaptureV1> = {}): PublicAuditConsentUiCaptureV1 {
  return {
    status: "complete",
    causeCode: null,
    phase: "before_consent",
    viewport: { width: 800, height: 600 },
    screenshot: null,
    nodes: [REJECT_NODE],
    ...overrides,
  };
}

function harness() {
  const page = new EventEmitter();
  Object.assign(page, { frames: () => [], url: () => "https://fixture.example.net/" });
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

const createStep = () => createPublicAuditV2RejectAfterObserve(undefined, vi.fn(), { retryDelayMs: 0, locatorV2: true });

describe("recuperación acotada antes del clic (reintentos sin clic)", () => {
  beforeEach(() => {
    vi.mocked(capturePublicAuditConsentUiV1).mockReset();
    vi.mocked(executePublicAuditConsentControlActionV1).mockReset();
  });

  it("aplica el rechazo si el control aparece en el segundo intento, con un solo clic", async () => {
    const { context } = harness();
    vi.mocked(capturePublicAuditConsentUiV1)
      .mockResolvedValueOnce(capture({ nodes: [NO_CONTROL_NODE] }))
      .mockResolvedValue(capture());
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_stale" });

    await expect(createStep()(context)).resolves.toEqual({ status: "click_not_applied" });
    expect(executePublicAuditConsentControlActionV1).toHaveBeenCalledTimes(1);
  });

  it("sin control en los 3 intentos devuelve control_not_found sin ningún clic", async () => {
    const { context } = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ nodes: [NO_CONTROL_NODE] }));

    await expect(createStep()(context)).resolves.toEqual({ status: "control_not_found" });
    expect(capturePublicAuditConsentUiV1).toHaveBeenCalledTimes(3);
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
  });

  it("una captura incompleta seguida de una completa continúa y no es capture_failed", async () => {
    const { context } = harness();
    vi.mocked(capturePublicAuditConsentUiV1)
      .mockResolvedValueOnce(capture({ status: "failed", causeCode: "capture_protocol_failed", nodes: [] }))
      .mockResolvedValue(capture());
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_stale" });

    await expect(createStep()(context)).resolves.toEqual({ status: "click_not_applied" });
    expect(capturePublicAuditConsentUiV1).toHaveBeenCalledTimes(2);
  });

  it("dos controles en el primer intento y uno en el segundo no es control_ambiguous", async () => {
    const { context } = harness();
    vi.mocked(capturePublicAuditConsentUiV1)
      .mockResolvedValueOnce(capture({ nodes: [REJECT_NODE, { role: "button", text: "Rechazar", states: {} }] }))
      .mockResolvedValue(capture());
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_stale" });

    await expect(createStep()(context)).resolves.toEqual({ status: "click_not_applied" });
    expect(executePublicAuditConsentControlActionV1).toHaveBeenCalledTimes(1);
  });

  it("no reintenta un fallo de clic: tras un clic no aplicado no hay segunda acción", async () => {
    const { context } = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture());
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "uncertain", causeCode: "consent_action_outcome_uncertain" });

    await expect(createStep()(context)).resolves.toEqual({ status: "click_uncertain" });
    expect(executePublicAuditConsentControlActionV1).toHaveBeenCalledTimes(1);
    expect(capturePublicAuditConsentUiV1).toHaveBeenCalledTimes(1);
  });

  it("no reintenta si el presupuesto restante ya no alcanza", async () => {
    const { context } = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ nodes: [NO_CONTROL_NODE] }));

    await expect(createPublicAuditV2RejectAfterObserve(undefined, vi.fn(), { retryDelayMs: 0, locatorV2: true })({ ...context, remainingMs: 0 }))
      .resolves.toEqual({ status: "control_not_found" });
    expect(capturePublicAuditConsentUiV1).toHaveBeenCalledTimes(1);
  });
});
