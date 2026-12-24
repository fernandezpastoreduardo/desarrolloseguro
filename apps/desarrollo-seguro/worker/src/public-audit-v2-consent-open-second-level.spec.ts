import { EventEmitter } from "node:events";
import type { BrowserContext, Page } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { executePublicAuditConsentControlActionV1 } from "./public-audit-consent-control-action-v1.js";
import { capturePublicAuditConsentUiV1, type PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditV2AfterObserveContext } from "./public-audit-v2-browser-observation.js";
import { ThirdPartyRequestTracker, type DiscardCounter } from "./public-audit-v2-browser-request-tracker.js";
import { PUBLIC_AUDIT_V2_OPEN_CONSENT_NAMES } from "./public-audit-v2-consent-open-vocabulary.js";
import { PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES } from "./public-audit-v2-consent-reject-vocabulary.js";
import { readConsentAncestorsByDomId } from "./public-audit-v2-consent-container-context.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";

vi.mock("./public-audit-consent-ui-capture-v1.js", () => ({ capturePublicAuditConsentUiV1: vi.fn() }));
vi.mock("./public-audit-consent-control-action-v1.js", () => ({ executePublicAuditConsentControlActionV1: vi.fn() }));
vi.mock("./public-audit-v2-consent-container-context.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./public-audit-v2-consent-container-context.js")>()),
  readConsentAncestorsByDomId: vi.fn(),
}));

/*
 * Rechazo en segundo nivel (spec «Rechazo en segundo nivel con vocabulario aprobado», 2026-12-24). Dobles: la captura y la
 * acción V1 se sustituyen; el localizador es real. El contexto de contenedor (`consentContainer`, spec «Segundo nivel solo
 * dentro del contenedor de consentimiento», CAP3) se sustituye por ancestros fijos por identificador DOM.
 */

const OPENER = { role: "button", text: "Configurar cookies", states: {}, domId: "open-in" } as const;
const REJECT = { role: "button", text: "Rechazar todo", states: {}, domId: "reject-in" } as const;
/** Ajustes de un reproductor, fuera de cualquier contenedor de consentimiento. */
const PLAYER_SETTINGS = { role: "button", text: "Ajustes", states: {}, domId: "open-out" } as const;
/** Control de apertura sin identificador DOM: sin contexto demostrable. */
const OPENER_NO_ID = { role: "button", text: "Configurar", states: {} } as const;

const COOKIE_DIALOG = { tag: "div", id: "", role: "dialog", classes: "", text: "Usamos cookies para medir la audiencia" };
const PLAYER_CONTEXT = { tag: "div", id: "", role: null, classes: "video-player", text: "Reproductor de vídeo Ajustes" };

function capture(nodes: PublicAuditConsentUiCaptureV1["nodes"]): PublicAuditConsentUiCaptureV1 {
  return {
    status: "complete", causeCode: null, phase: "before_consent", viewport: { width: 800, height: 600 },
    screenshot: null, nodes,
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

const step = () => createPublicAuditV2RejectAfterObserve(undefined, vi.fn(), { retryDelayMs: 0, locatorV2: true });

/** Tres pasadas de reintento sin rechazo (la última sirve de instantánea para el clic de apertura), después la captura posterior. */
function captureSequence(after: PublicAuditConsentUiCaptureV1["nodes"]): void {
  const initial = capture([OPENER]);
  vi.mocked(capturePublicAuditConsentUiV1)
    .mockResolvedValueOnce(initial).mockResolvedValueOnce(initial).mockResolvedValueOnce(initial)
    .mockResolvedValue(capture(after));
}

describe("rechazo en segundo nivel (apertura única y luego rechazo)", () => {
  beforeEach(() => {
    vi.mocked(capturePublicAuditConsentUiV1).mockReset();
    vi.mocked(executePublicAuditConsentControlActionV1).mockReset();
    vi.mocked(readConsentAncestorsByDomId).mockReset();
    vi.mocked(readConsentAncestorsByDomId).mockResolvedValue({
      "open-in": [COOKIE_DIALOG], "reject-in": [COOKIE_DIALOG], "open-out": [PLAYER_CONTEXT],
    });
  });

  it("Ajustes de un reproductor fuera de contenedor de consentimiento no se clica", async () => {
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture([PLAYER_SETTINGS]));
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "applied" });

    await expect(step()(context())).resolves.toEqual({ status: "control_not_found" });
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
  });

  it("«Configurar» sin identificador DOM (sin contexto demostrable) no se clica", async () => {
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture([OPENER_NO_ID]));
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "applied" });

    await expect(step()(context())).resolves.toEqual({ status: "control_not_found" });
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
  });

  it("abre con un único clic de apertura y luego hace el clic de rechazo", async () => {
    captureSequence([REJECT]);
    vi.mocked(executePublicAuditConsentControlActionV1)
      .mockResolvedValueOnce({ status: "applied" })
      .mockResolvedValueOnce({ status: "not_applied", causeCode: "consent_control_stale" });

    await expect(step()(context())).resolves.toEqual({ status: "click_not_applied" });
    const intents = vi.mocked(executePublicAuditConsentControlActionV1).mock.calls.map(([options]) => options.allowedIntents);
    expect(intents).toEqual([["open_consent_options"], ["reject_consent"]]);
  });

  it("sin rechazo tras la apertura devuelve control_not_found con un solo clic de apertura", async () => {
    captureSequence([OPENER]);
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValueOnce({ status: "applied" });

    await expect(step()(context())).resolves.toEqual({ status: "control_not_found" });
    expect(executePublicAuditConsentControlActionV1).toHaveBeenCalledTimes(1);
  });

  it("apertura no aplicada termina sin clic de rechazo", async () => {
    captureSequence([REJECT]);
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValueOnce({ status: "not_applied", causeCode: "consent_control_stale" });

    await expect(step()(context())).resolves.toEqual({ status: "click_not_applied" });
    expect(executePublicAuditConsentControlActionV1).toHaveBeenCalledTimes(1);
  });

  it("apertura incierta termina como click_uncertain sin clic de rechazo", async () => {
    captureSequence([REJECT]);
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValueOnce({ status: "uncertain", causeCode: "consent_action_outcome_uncertain" });

    await expect(step()(context())).resolves.toEqual({ status: "click_uncertain" });
    expect(executePublicAuditConsentControlActionV1).toHaveBeenCalledTimes(1);
  });

  it("con el rechazo visible desde el principio no hace clic de apertura", async () => {
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture([OPENER, REJECT]));
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_stale" });

    await expect(step()(context())).resolves.toEqual({ status: "click_not_applied" });
    const intents = vi.mocked(executePublicAuditConsentControlActionV1).mock.calls.map(([options]) => options.allowedIntents);
    expect(intents).toEqual([["reject_consent"]]);
  });
});

describe("vocabulario de apertura", () => {
  it("es el literal aprobado del dictamen y no solapa aceptar ni rechazar", () => {
    expect(PUBLIC_AUDIT_V2_OPEN_CONSENT_NAMES).toEqual(expect.arrayContaining([
      "Configurar", "Configurar cookies", "Personalizar", "Gestionar cookies", "Gestionar consentimiento",
      "Configurar las cookies", "Configuración de cookies", "Gestionar las cookies", "Configure cookies", "Manage cookies",
    ]));
    const reject = new Set<string>(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES.map((name) => name.toLowerCase()));
    for (const accept of ["Aceptar", "Aceptar todo", "Accept all", "Allow all"]) {
      expect(PUBLIC_AUDIT_V2_OPEN_CONSENT_NAMES).not.toContain(accept);
      expect(reject.has(accept.toLowerCase())).toBe(false);
    }
  });
});
