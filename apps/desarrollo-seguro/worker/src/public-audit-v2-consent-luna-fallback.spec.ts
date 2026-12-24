import { EventEmitter } from "node:events";
import type { BrowserContext, Page } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicAuditConsentUiInterpretationV1 } from "@desarrolloseguro/core";
import { executePublicAuditConsentControlActionV1 } from "./public-audit-consent-control-action-v1.js";
import { capturePublicAuditConsentUiV1, type PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditV2AfterObserveContext } from "./public-audit-v2-browser-observation.js";
import { ThirdPartyRequestTracker, type DiscardCounter } from "./public-audit-v2-browser-request-tracker.js";
import {
  createPublicAuditV2ConsentLunaInterpreter,
  isConsentLunaFallbackEnabled,
  validateConsentLunaRejectProposal,
} from "./public-audit-v2-consent-luna-fallback.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";

vi.mock("./public-audit-consent-ui-capture-v1.js", () => ({ capturePublicAuditConsentUiV1: vi.fn() }));
vi.mock("./public-audit-consent-control-action-v1.js", () => ({ executePublicAuditConsentControlActionV1: vi.fn() }));

/*
 * Respaldo con Luna solo para consentimiento (spec «Luna como respaldo solo para consentimiento», 2026-12-24).
 * Luna se sustituye por un doble: estas pruebas no hacen llamadas de red ni usan claves.
 */

const REJECT = { role: "button", text: "Rechazar todo", states: {} } as const;
const OTHER = { role: "button", text: "Más información", states: {} } as const;

function capture(overrides: Partial<PublicAuditConsentUiCaptureV1> = {}): PublicAuditConsentUiCaptureV1 {
  return {
    status: "complete",
    causeCode: null,
    phase: "before_consent",
    viewport: { width: 800, height: 600 },
    screenshot: new Uint8Array([1]),
    nodes: [OTHER, REJECT],
    ...overrides,
  } as PublicAuditConsentUiCaptureV1;
}

function proposal(overrides: Partial<PublicAuditConsentUiInterpretationV1> = {}): PublicAuditConsentUiInterpretationV1 {
  return {
    policyVersion: "public-audit-consent-ui-interpretation-v1",
    bannerPresence: "visible",
    certainty: "confirmed",
    controls: [{ intent: "reject_all", role: "button", label: "Rechazar todo", nodeIndex: 1, certainty: "confirmed" }],
    ...overrides,
  };
}

describe("bandera del respaldo con Luna", () => {
  it("solo está activa con el valor exacto «true»; por defecto está apagada", () => {
    expect(isConsentLunaFallbackEnabled({ DS_PUBLIC_AUDIT_V2_CONSENT_LUNA_FALLBACK_ENABLED: "true" })).toBe(true);
    for (const value of [undefined, "", "false", "1", "TRUE", "yes"]) {
      expect(isConsentLunaFallbackEnabled({ DS_PUBLIC_AUDIT_V2_CONSENT_LUNA_FALLBACK_ENABLED: value })).toBe(false);
    }
    expect(isConsentLunaFallbackEnabled({})).toBe(false);
  });
});

describe("validación determinista de la propuesta de Luna", () => {
  it("acepta un único control de rechazo confirmado que coincide con un nodo de la captura", () => {
    expect(validateConsentLunaRejectProposal(proposal(), capture())).toEqual({ nodeIndex: 1, role: "button", label: "Rechazar todo" });
  });

  it.each([
    ["interpretación ausente", null],
    ["banner no visible", proposal({ bannerPresence: "not_visible" })],
    ["certeza no confirmada", proposal({ controls: [{ intent: "reject_all", role: "button", label: "Rechazar todo", nodeIndex: 1, certainty: "candidate" }] })],
    ["control de aceptación presente", proposal({ controls: [
      { intent: "reject_all", role: "button", label: "Rechazar todo", nodeIndex: 1, certainty: "confirmed" },
      { intent: "accept_all", role: "button", label: "Rechazar todo", nodeIndex: 0, certainty: "confirmed" },
    ] })],
    ["dos controles de rechazo", proposal({ controls: [
      { intent: "reject_all", role: "button", label: "Rechazar todo", nodeIndex: 1, certainty: "confirmed" },
      { intent: "reject_optional", role: "button", label: "Rechazar todo", nodeIndex: 1, certainty: "confirmed" },
    ] })],
    ["nodeIndex fuera de la captura", proposal({ controls: [{ intent: "reject_all", role: "button", label: "Rechazar todo", nodeIndex: 9, certainty: "confirmed" }] })],
    ["etiqueta distinta del nodo", proposal({ controls: [{ intent: "reject_all", role: "button", label: "Rechazar", nodeIndex: 1, certainty: "confirmed" }] })],
    ["rol distinto del nodo", proposal({ controls: [{ intent: "reject_all", role: "link", label: "Rechazar todo", nodeIndex: 1, certainty: "confirmed" }] })],
    ["etiqueta fuera del vocabulario cerrado", proposal({ controls: [{ intent: "reject_all", role: "button", label: "Gestionar", nodeIndex: 0, certainty: "confirmed" }] })],
  ])("descarta: %s", (_name, input) => {
    expect(validateConsentLunaRejectProposal(input, capture())).toBeNull();
  });
});

describe("intérprete acotado", () => {
  it("devuelve null ante error del cliente, sin propagarlo", async () => {
    const interpreter = createPublicAuditV2ConsentLunaInterpreter({ interpret: vi.fn(async () => { throw new Error("x"); }) });
    await expect(interpreter(capture(), { signal: new AbortController().signal, timeoutMs: 1000 })).resolves.toBeNull();
  });

  it("aborta la llamada al agotar el tiempo límite y devuelve null", async () => {
    const interpreter = createPublicAuditV2ConsentLunaInterpreter({
      interpret: (_c, options) => new Promise((_resolve, reject) => {
        options?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      }),
    });
    await expect(interpreter(capture(), { signal: new AbortController().signal, timeoutMs: 5 })).resolves.toBeNull();
  });
});

function harness() {
  const page = new EventEmitter();
  Object.assign(page, { frames: () => [], url: () => "https://fixture.example.net/" });
  const counter: DiscardCounter = { discardedEntries: 0, unreadEntries: 0 };
  const tracker = new ThirdPartyRequestTracker("fixture.example.net", counter);
  tracker.attach(page as unknown as Page);
  const session = { send: vi.fn(async () => ({ nodes: [] })), detach: vi.fn(async () => undefined) };
  const browserContext = { newCDPSession: vi.fn(async () => session), cookies: vi.fn(async () => []) };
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

describe("paso de rechazo con respaldo de Luna (dobles)", () => {
  beforeEach(() => {
    vi.mocked(capturePublicAuditConsentUiV1).mockReset();
    vi.mocked(executePublicAuditConsentControlActionV1).mockReset();
  });

  it("con la bandera apagada no llama a Luna y mantiene control_not_found", async () => {
    const { context } = harness();
    const interpret = vi.fn(async () => proposal());
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ nodes: [OTHER] }));

    const step = createPublicAuditV2RejectAfterObserve(undefined, vi.fn(), { retryDelayMs: 0, locatorV2: true, consentLuna: { enabled: false, interpret } });
    await expect(step(context)).resolves.toEqual({ status: "control_not_found" });
    expect(interpret).not.toHaveBeenCalled();
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
  });

  it("con la bandera activa y una propuesta válida hace un único clic de rechazo y lee el estado", async () => {
    const { context } = harness();
    const interpret = vi.fn(async () => proposal());
    // Tres pasadas deterministas sin control; la captura con pantalla de Luna sí contiene el botón.
    vi.mocked(capturePublicAuditConsentUiV1)
      .mockResolvedValueOnce(capture({ nodes: [OTHER] }))
      .mockResolvedValueOnce(capture({ nodes: [OTHER] }))
      .mockResolvedValueOnce(capture({ nodes: [OTHER] }))
      .mockResolvedValue(capture());
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_stale" });

    const step = createPublicAuditV2RejectAfterObserve(undefined, vi.fn(), { retryDelayMs: 0, locatorV2: true, consentLuna: { enabled: true, interpret } });
    await expect(step(context)).resolves.toEqual({ status: "click_not_applied" });
    expect(interpret).toHaveBeenCalledTimes(1);
    expect(executePublicAuditConsentControlActionV1).toHaveBeenCalledWith(expect.objectContaining({
      selection: { intent: "reject_consent", role: "button", label: "Rechazar todo", nodeIndex: 1 },
      allowedIntents: ["reject_consent"],
    }));
  });

  it("con una propuesta no válida no hace clic y mantiene el estado determinista", async () => {
    const { context } = harness();
    const interpret = vi.fn(async () => proposal({ bannerPresence: "indeterminate" }));
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ nodes: [OTHER] }));

    const step = createPublicAuditV2RejectAfterObserve(undefined, vi.fn(), { retryDelayMs: 0, locatorV2: true, consentLuna: { enabled: true, interpret } });
    await expect(step(context)).resolves.toEqual({ status: "control_not_found" });
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
  });

  it("no invoca a Luna tras capture_failed (sin entrada para Luna)", async () => {
    const { context } = harness();
    const interpret = vi.fn(async () => proposal());
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ status: "failed", causeCode: "capture_protocol_failed", nodes: [] }));

    const step = createPublicAuditV2RejectAfterObserve(undefined, vi.fn(), { retryDelayMs: 0, locatorV2: true, consentLuna: { enabled: true, interpret } });
    await expect(step(context)).resolves.toEqual({ status: "capture_failed" });
    expect(interpret).not.toHaveBeenCalled();
  });
});
