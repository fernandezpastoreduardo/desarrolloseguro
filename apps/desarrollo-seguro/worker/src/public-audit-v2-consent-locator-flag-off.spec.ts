import { EventEmitter } from "node:events";
import type { BrowserContext, Page } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { executePublicAuditConsentControlActionV1 } from "./public-audit-consent-control-action-v1.js";
import { capturePublicAuditConsentUiV1, type PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditV2AfterObserveContext } from "./public-audit-v2-browser-observation.js";
import { ThirdPartyRequestTracker, type DiscardCounter } from "./public-audit-v2-browser-request-tracker.js";
import { readConsentAncestorsByDomId } from "./public-audit-v2-consent-container-context.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";

vi.mock("./public-audit-consent-ui-capture-v1.js", () => ({ capturePublicAuditConsentUiV1: vi.fn() }));
vi.mock("./public-audit-consent-control-action-v1.js", () => ({ executePublicAuditConsentControlActionV1: vi.fn() }));
vi.mock("./public-audit-v2-consent-container-context.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./public-audit-v2-consent-container-context.js")>()),
  readConsentAncestorsByDomId: vi.fn(),
}));

/*
 * Bandera apagada (por defecto): el paso de rechazo debe comportarse como la rama principal anterior a los cambios de
 * CAP2 y CAP3 (commit d7579c58 integrado en main). Cuatro comportamientos que no deben cambiar sin la bandera:
 *   1. no se abre el segundo nivel (ningún clic de apertura, ni dentro de un contenedor de consentimiento);
 *   2. no se descartan controles medidos ocultos antes de localizar, y la captura no pide medición;
 *   3. una sola captura antes del clic (sin reintentos);
 *   4. el resultado de la captura inicial sin rechazo es control_not_found sin clic.
 * Dobles: captura y acción V1 sustituidas; el localizador y los lectores son reales.
 */

const REJECT = { role: "button", text: "Rechazar todo", states: {} } as const;
const OPENER_IN_DIALOG = { role: "button", text: "Configurar cookies", states: {}, domId: "open-in" } as const;
const COOKIE_DIALOG_ANCESTORS = [{ tag: "div", id: "", role: "dialog", classes: "", text: "Usamos cookies para medir la audiencia" }];
const HIDDEN_MEASURE = { box: { x: 10, y: 10, width: 120, height: 40 }, opacity: 0, visibility: "visible", centerCovered: false };

function capture(nodes: PublicAuditConsentUiCaptureV1["nodes"], overrides: Partial<PublicAuditConsentUiCaptureV1> = {}): PublicAuditConsentUiCaptureV1 {
  return {
    status: "complete", causeCode: null, phase: "before_consent", viewport: { width: 800, height: 600 },
    screenshot: null, nodes, ...overrides,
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

describe("paso de rechazo con la bandera apagada (igual que main)", () => {
  beforeEach(() => {
    vi.mocked(capturePublicAuditConsentUiV1).mockReset();
    vi.mocked(executePublicAuditConsentControlActionV1).mockReset();
    vi.mocked(readConsentAncestorsByDomId).mockReset();
  });

  it("no hace clic de apertura aunque «Configurar cookies» esté dentro de un diálogo de cookies", async () => {
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture([OPENER_IN_DIALOG]));
    vi.mocked(readConsentAncestorsByDomId).mockResolvedValue({ "open-in": COOKIE_DIALOG_ANCESTORS });
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_stale" });

    const result = await createPublicAuditV2RejectAfterObserve(undefined, vi.fn(), { retryDelayMs: 0 })(context());

    expect(result).toEqual({ status: "control_not_found" });
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
    expect(readConsentAncestorsByDomId).not.toHaveBeenCalled();
  });

  it("no descarta controles por visibilidad medida y no pide medición en la captura", async () => {
    // La medición solo llega si la captura la pide (includeMeasures): así se comporta el navegador real.
    vi.mocked(capturePublicAuditConsentUiV1).mockImplementation(async (options) =>
      capture([options.includeMeasures === true ? { ...REJECT, measure: HIDDEN_MEASURE } : REJECT]));
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_stale" });

    const result = await createPublicAuditV2RejectAfterObserve(undefined, vi.fn())(context());

    expect(result).toEqual({ status: "click_not_applied" });
    expect(executePublicAuditConsentControlActionV1).toHaveBeenCalledTimes(1);
    const captureOptions = vi.mocked(capturePublicAuditConsentUiV1).mock.calls.map(([options]) => options);
    expect(captureOptions.every((options) => options.includeMeasures !== true)).toBe(true);
  });

  it("hace una sola captura antes del clic: un banner que llega tarde no se reintenta", async () => {
    vi.mocked(capturePublicAuditConsentUiV1)
      .mockResolvedValueOnce(capture([]))
      .mockResolvedValue(capture([REJECT]));
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_stale" });

    const result = await createPublicAuditV2RejectAfterObserve(undefined, vi.fn(), { retryDelayMs: 0 })(context());

    expect(result).toEqual({ status: "control_not_found" });
    expect(capturePublicAuditConsentUiV1).toHaveBeenCalledTimes(1);
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
  });
});
