import { EventEmitter } from "node:events";
import type { BrowserContext, Page } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { executePublicAuditConsentControlActionV1 } from "./public-audit-consent-control-action-v1.js";
import { capturePublicAuditConsentUiV1, type PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditV2AfterObserveContext } from "./public-audit-v2-browser-observation.js";
import { ThirdPartyRequestTracker, type DiscardCounter } from "./public-audit-v2-browser-request-tracker.js";
import {
  CONSENT_LUNA_DAILY_CALL_CAP,
  CONSENT_LUNA_MAX_SCREENSHOT_BYTES,
  consentLunaCaptureScopeAllowed,
  createConsentLunaBudget,
  rejectMotiveOf,
} from "./public-audit-v2-consent-luna-limits.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";

vi.mock("./public-audit-consent-ui-capture-v1.js", () => ({ capturePublicAuditConsentUiV1: vi.fn() }));
vi.mock("./public-audit-consent-control-action-v1.js", () => ({ executePublicAuditConsentControlActionV1: vi.fn() }));

/*
 * Límites del respaldo con Luna (spec «Límites del respaldo con Luna y motivo llano», 2026-12-24). Dobles puros: sin red.
 */

const DAY_ONE = new Date("2026-12-24T10:00:00.000Z");
const DAY_TWO = new Date("2026-12-25T00:00:01.000Z");

describe("límites del respaldo con Luna", () => {
  it("fija los topes de la spec", () => {
    expect(CONSENT_LUNA_MAX_SCREENSHOT_BYTES).toBe(262_144);
    expect(CONSENT_LUNA_DAILY_CALL_CAP).toBe(50);
  });

  it("guardia de alcance (dictamen 37, punto 2): solo admite el recorte a la región del aviso", () => {
    expect(consentLunaCaptureScopeAllowed("notice_region_crop")).toEqual({ ok: true });
    expect(consentLunaCaptureScopeAllowed("full_viewport")).toEqual({ ok: false, reason: "luna_full_capture_forbidden" });
  });

  it("permite una única llamada por análisis", () => {
    const analysis = createConsentLunaBudget(50, () => DAY_ONE).forAnalysis();
    expect(analysis.reserve(1000)).toEqual({ ok: true });
    expect(analysis.reserve(1000)).toEqual({ ok: false, reason: "luna_analysis_call_limit" });
  });

  it("rechaza una captura por encima del tope de bytes sin consumir cupo", () => {
    const budget = createConsentLunaBudget(1, () => DAY_ONE);
    expect(budget.forAnalysis().reserve(CONSENT_LUNA_MAX_SCREENSHOT_BYTES + 1)).toEqual({ ok: false, reason: "luna_input_too_large" });
    expect(budget.forAnalysis().reserve(CONSENT_LUNA_MAX_SCREENSHOT_BYTES)).toEqual({ ok: true });
  });

  it("aplica el tope diario global entre análisis y se reinicia al cambiar de día UTC", () => {
    let now = DAY_ONE;
    const budget = createConsentLunaBudget(2, () => now);
    expect(budget.forAnalysis().reserve(10)).toEqual({ ok: true });
    expect(budget.forAnalysis().reserve(10)).toEqual({ ok: true });
    expect(budget.forAnalysis().reserve(10)).toEqual({ ok: false, reason: "luna_daily_cap_reached" });
    now = DAY_TWO;
    expect(budget.forAnalysis().reserve(10)).toEqual({ ok: true });
  });
});

describe("motivo llano de «No evaluado» tras rechazar", () => {
  it.each([
    ["control_not_found", "reject_control_not_found"],
    ["control_ambiguous", "reject_control_ambiguous"],
    ["capture_failed", "reject_capture_failed"],
    ["click_not_applied", "reject_click_not_applied"],
    ["click_uncertain", "reject_click_uncertain"],
    ["reading_failed", "reject_reading_failed"],
  ] as const)("%s produce el código %s", (status, code) => {
    expect(rejectMotiveOf(status)).toEqual({ code, text: null });
  });

  it("un estado aplicado no produce motivo", () => {
    expect(rejectMotiveOf("applied")).toBeNull();
  });
});

const REJECT_NODE = { role: "button", text: "Rechazar todo", states: {} } as const;
const OTHER_NODE = { role: "button", text: "Más información", states: {} } as const;

function capture(overrides: Partial<PublicAuditConsentUiCaptureV1> = {}): PublicAuditConsentUiCaptureV1 {
  return {
    status: "complete", causeCode: null, phase: "before_consent", viewport: { width: 800, height: 600 },
    screenshot: new Uint8Array([1]), nodes: [OTHER_NODE, REJECT_NODE], ...overrides,
  } as PublicAuditConsentUiCaptureV1;
}

function context(): PublicAuditV2AfterObserveContext {
  const page = new EventEmitter();
  Object.assign(page, { frames: () => [], url: () => "https://fixture.example.net/" });
  const counter: DiscardCounter = { discardedEntries: 0, unreadEntries: 0 };
  const tracker = new ThirdPartyRequestTracker("fixture.example.net", counter);
  tracker.attach(page as unknown as Page);
  const session = { send: vi.fn(async () => ({ nodes: [] })), detach: vi.fn(async () => undefined) };
  return {
    page: page as unknown as Page,
    context: { newCDPSession: vi.fn(async () => session), cookies: vi.fn(async () => []) } as unknown as BrowserContext,
    tracker, counter, signal: new AbortController().signal, remainingMs: 60_000,
  };
}

describe("paso de rechazo con límites de Luna (dobles)", () => {
  beforeEach(() => {
    vi.mocked(capturePublicAuditConsentUiV1).mockReset();
    vi.mocked(executePublicAuditConsentControlActionV1).mockReset();
  });

  it("con el tope diario agotado no llama a Luna y conserva el estado determinista", async () => {
    const budget = createConsentLunaBudget(0, () => DAY_ONE);
    const interpret = vi.fn(async () => null);
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ nodes: [OTHER_NODE] }));

    const step = createPublicAuditV2RejectAfterObserve(undefined, vi.fn(), {
      retryDelayMs: 0,
      consentLuna: { enabled: true, interpret, budget },
    });
    await expect(step(context())).resolves.toEqual({ status: "control_not_found" });
    expect(interpret).not.toHaveBeenCalled();
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
  });
});
