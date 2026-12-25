import { EventEmitter } from "node:events";
import type { BrowserContext, Page, Request } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { executePublicAuditConsentControlActionV1 } from "./public-audit-consent-control-action-v1.js";
import { capturePublicAuditConsentUiV1, type PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditV2AfterObserveContext } from "./public-audit-v2-browser-observation.js";
import type { PublicAuditV2CookielessIdentifier } from "./public-audit-v2-browser-observation-types.js";
import { ThirdPartyRequestTracker, type DiscardCounter } from "./public-audit-v2-browser-request-tracker.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";

vi.mock("./public-audit-consent-ui-capture-v1.js", () => ({ capturePublicAuditConsentUiV1: vi.fn() }));
vi.mock("./public-audit-consent-control-action-v1.js", () => ({ executePublicAuditConsentControlActionV1: vi.fn() }));

/*
 * Dobles de la lógica de estados: la captura y la acción V1 se sustituyen; el localizador, el vigilante de carga, el
 * tracker y los lectores de estado son los reales, alimentados por una página que emite eventos de red.
 */

const REJECT_NODE = { role: "button", text: "Rechazar todo", states: {} };

function capture(overrides: Partial<PublicAuditConsentUiCaptureV1> = {}): PublicAuditConsentUiCaptureV1 {
  return {
    status: "complete",
    causeCode: null,
    phase: "before_consent",
    viewport: { width: 800, height: 600 },
    screenshot: new Uint8Array([1]),
    nodes: [REJECT_NODE],
    ...overrides,
  };
}

function fakeRequest(url: string): Request {
  return {
    url: () => url,
    resourceType: () => "image",
    sizes: async () => ({ responseBodySize: 0, responseHeadersSize: 0 }),
  } as unknown as Request;
}

type Harness = {
  page: EventEmitter;
  session: { send: ReturnType<typeof vi.fn>; detach: ReturnType<typeof vi.fn> };
  browserContext: { newCDPSession: ReturnType<typeof vi.fn>; cookies: ReturnType<typeof vi.fn> };
  tracker: ThirdPartyRequestTracker;
  counter: DiscardCounter;
  signal: AbortSignal;
};

function harness(): Harness {
  const page = new EventEmitter();
  Object.assign(page, { frames: () => [], waitForTimeout: async () => undefined, url: () => "https://fixture.example.net/" });
  const counter: DiscardCounter = { discardedEntries: 0, unreadEntries: 0 };
  const tracker = new ThirdPartyRequestTracker("fixture.example.net", counter);
  tracker.attach(page as unknown as Page);
  const session = { send: vi.fn(async () => ({ nodes: [] })), detach: vi.fn(async () => undefined) };
  const browserContext = {
    newCDPSession: vi.fn(async () => session),
    cookies: vi.fn(async () => [{ name: "ds_after", domain: ".fixture.example.net", secure: false, httpOnly: true, sameSite: "Lax", expires: -1 }]),
  };
  return { page, session, browserContext, tracker, counter, signal: new AbortController().signal };
}

function contextOf(h: Harness, remainingMs = 60_000): PublicAuditV2AfterObserveContext {
  return {
    page: h.page as unknown as Page,
    context: h.browserContext as unknown as BrowserContext,
    tracker: h.tracker,
    counter: h.counter,
    signal: h.signal,
    remainingMs,
  };
}

/** Simula un clic aplicado que dispara una petición de terceros ya terminada. */
function applyClickWithRequest(h: Harness, url: string): void {
  vi.mocked(executePublicAuditConsentControlActionV1).mockImplementation(async () => {
    const request = fakeRequest(url);
    h.page.emit("request", request);
    h.page.emit("requestfinished", request);
    return { status: "applied" };
  });
}

describe("createPublicAuditV2RejectAfterObserve (dobles)", () => {
  beforeEach(() => {
    vi.mocked(capturePublicAuditConsentUiV1).mockReset();
    vi.mocked(executePublicAuditConsentControlActionV1).mockReset();
  });

  it.each(["failed", "incomplete"] as const)("devuelve capture_failed cuando la captura queda %s", async (status) => {
    const h = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ status, screenshot: null }));

    await expect(createPublicAuditV2RejectAfterObserve(undefined, vi.fn())(contextOf(h))).resolves.toEqual({ status: "capture_failed" });
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
    expect(h.session.detach).toHaveBeenCalledTimes(1);
  });

  it("captura ambas veces solo botones y enlaces, sin pantalla y con identificadores DOM", async () => {
    const h = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ screenshot: null }));
    vi.mocked(executePublicAuditConsentControlActionV1).mockImplementation(async (options) => {
      await options.captureCurrent();
      return { status: "applied" };
    });

    await createPublicAuditV2RejectAfterObserve(undefined, vi.fn())(contextOf(h));

    const expected = { includeDomIds: true, includeScreenshot: false, projection: "reject_controls" };
    expect(vi.mocked(capturePublicAuditConsentUiV1).mock.calls.map(([options]) => options)).toEqual([
      expect.objectContaining(expected),
      expect.objectContaining(expected),
    ]);
  });

  it("registra un diagnóstico seguro con la causa cuando la captura inicial queda incompleta", async () => {
    const h = harness();
    const writeDiagnostic = vi.fn();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({
      status: "incomplete",
      causeCode: "capture_budget_exceeded",
      screenshot: null,
      nodes: Array.from({ length: 512 }, () => REJECT_NODE),
    }));

    await expect(createPublicAuditV2RejectAfterObserve(undefined, writeDiagnostic)(contextOf(h))).resolves.toEqual({ status: "capture_failed" });
    expect(writeDiagnostic).toHaveBeenCalledTimes(1);
    expect(writeDiagnostic).toHaveBeenCalledWith({
      type: "public_audit_v2_reject_capture",
      stage: "before_click",
      status: "incomplete",
      causeCode: "capture_budget_exceeded",
      projectedNodes: 512,
    });
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
  });

  it("registra la causa de una captura de verificación incompleta sin cambiar el estado capture_failed", async () => {
    const h = harness();
    const writeDiagnostic = vi.fn();
    vi.mocked(capturePublicAuditConsentUiV1)
      .mockResolvedValueOnce(capture({ screenshot: null }))
      .mockResolvedValueOnce(capture({ status: "failed", causeCode: "capture_protocol_failed", screenshot: null, nodes: [] }));
    vi.mocked(executePublicAuditConsentControlActionV1).mockImplementation(async (options) => {
      await options.captureCurrent();
      return { status: "not_applied", causeCode: "consent_control_stale" };
    });

    await expect(createPublicAuditV2RejectAfterObserve(undefined, writeDiagnostic)(contextOf(h))).resolves.toEqual({ status: "click_not_applied", causeCode: "consent_control_stale" });
    expect(writeDiagnostic).toHaveBeenCalledWith({
      type: "public_audit_v2_reject_capture",
      stage: "before_verify",
      status: "failed",
      causeCode: "capture_protocol_failed",
      projectedNodes: 0,
    });
  });

  it("B5: el diagnóstico de control no localizado registra solo recuentos, sin textos de la página", async () => {
    const h = harness();
    const writeDiagnostic = vi.fn();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({
      nodes: [{ role: "button", text: "Configurar", states: {} }, { role: "link", text: "Política", states: {} }, { role: "heading", text: "Cookies", states: {} }],
    }));

    await expect(createPublicAuditV2RejectAfterObserve(undefined, writeDiagnostic)(contextOf(h))).resolves.toEqual({ status: "control_not_found" });
    expect(writeDiagnostic).toHaveBeenCalledTimes(1);
    expect(writeDiagnostic).toHaveBeenCalledWith({
      type: "public_audit_v2_reject_step",
      outcome: "control_not_found",
      causeCode: null,
      projectedNodes: 3,
      controlNodes: 2,
    });
    expect(JSON.stringify(writeDiagnostic.mock.calls)).not.toContain("Configurar");
  });

  it("B5: el diagnóstico de clic no aplicado conserva la causa de la acción", async () => {
    const h = harness();
    const writeDiagnostic = vi.fn();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture());
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_not_actionable" });

    await expect(createPublicAuditV2RejectAfterObserve(undefined, writeDiagnostic)(contextOf(h))).resolves.toEqual({ status: "click_not_applied", causeCode: "consent_control_not_actionable" });
    expect(writeDiagnostic).toHaveBeenCalledWith({
      type: "public_audit_v2_reject_step",
      outcome: "click_not_applied",
      causeCode: "consent_control_not_actionable",
      projectedNodes: 1,
      controlNodes: 1,
    });
  });

  it("B5: el diagnóstico de clic incierto conserva su causa", async () => {
    const h = harness();
    const writeDiagnostic = vi.fn();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture());
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "uncertain", causeCode: "consent_action_outcome_uncertain" });

    await expect(createPublicAuditV2RejectAfterObserve(undefined, writeDiagnostic)(contextOf(h))).resolves.toEqual({ status: "click_uncertain", causeCode: "consent_action_outcome_uncertain" });
    expect(writeDiagnostic).toHaveBeenCalledWith({
      type: "public_audit_v2_reject_step",
      outcome: "click_uncertain",
      causeCode: "consent_action_outcome_uncertain",
      projectedNodes: 1,
      controlNodes: 1,
    });
  });

  it("devuelve capture_failed si no se puede abrir la sesión CDP", async () => {
    const h = harness();
    h.browserContext.newCDPSession.mockRejectedValue(new Error("closed"));

    await expect(createPublicAuditV2RejectAfterObserve()(contextOf(h))).resolves.toEqual({ status: "capture_failed" });
    expect(capturePublicAuditConsentUiV1).not.toHaveBeenCalled();
  });

  it("devuelve control_not_found sin ningún clic", async () => {
    const h = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ nodes: [{ role: "button", text: "Configurar", states: {} }] }));

    await expect(createPublicAuditV2RejectAfterObserve()(contextOf(h))).resolves.toEqual({ status: "control_not_found" });
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
    expect(h.browserContext.cookies).not.toHaveBeenCalled();
  });

  it("INC56: si no se puede leer el árbol de candidatos sin rol la búsqueda falla, no concluye", async () => {
    const h = harness();
    h.session.send.mockRejectedValue(new Error("protocol"));
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ nodes: [] }));

    await expect(createPublicAuditV2RejectAfterObserve(undefined, vi.fn())(contextOf(h))).resolves.toEqual({ status: "capture_failed" });
  });

  it("INC56: un marco hijo que no se puede leer impide concluir la búsqueda", async () => {
    const h = harness();
    const evaluate = async (): Promise<boolean> => { throw new Error("cross-origin"); };
    Object.assign(h.page, { frames: () => [{ parentFrame: () => ({}), isDetached: () => false, evaluate }] });
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ nodes: [] }));
    const writeDiagnostic = vi.fn();

    await expect(createPublicAuditV2RejectAfterObserve(undefined, writeDiagnostic)(contextOf(h))).resolves.toEqual({ status: "capture_failed" });
    expect(writeDiagnostic).toHaveBeenCalledWith(expect.objectContaining({ outcome: "search_inconclusive", causeCode: "child_frame_not_examined" }));
  });

  it("un marco de cookies que no está a la vista se da por mirado y la búsqueda concluye", async () => {
    const h = harness();
    Object.assign(h.page, { frames: () => [{ parentFrame: () => ({}), isDetached: () => false, frameElement: async () => ({ isVisible: async () => false }), evaluate: async () => true }] });
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ nodes: [] }));

    await expect(createPublicAuditV2RejectAfterObserve(undefined, vi.fn())(contextOf(h))).resolves.toEqual({ status: "control_not_found" });
  });

  it("INC56: un marco hijo ajeno a las cookies no impide concluir", async () => {
    const h = harness();
    Object.assign(h.page, { frames: () => [{ parentFrame: () => ({}), isDetached: () => false, frameElement: async () => ({ isVisible: async () => false }), evaluate: async () => false }] });
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ nodes: [] }));

    await expect(createPublicAuditV2RejectAfterObserve(undefined, vi.fn())(contextOf(h))).resolves.toEqual({ status: "control_not_found" });
  });

  it("devuelve control_ambiguous con dos controles de rechazo distintos", async () => {
    const h = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({
      nodes: [REJECT_NODE, { role: "button", text: "Solo necesarias", states: {} }],
    }));

    await expect(createPublicAuditV2RejectAfterObserve()(contextOf(h))).resolves.toMatchObject({ status: "control_ambiguous", ambiguity: { candidateCount: 2, mechanismCount: 1, perMechanismCounts: [2], tieReason: "multiple_candidates_same_mechanism" } });
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
  });

  it("pasa a la acción V1 solo la selección de rechazo, la fase antes del consentimiento y la intención admitida", async () => {
    const h = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ nodes: [{ role: "link", text: "Rechazar", states: {} }] }));
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_not_actionable" });

    await createPublicAuditV2RejectAfterObserve()(contextOf(h));

    expect(executePublicAuditConsentControlActionV1).toHaveBeenCalledWith(expect.objectContaining({
      selection: { intent: "reject_consent", role: "link", label: "Rechazar", nodeIndex: 0 },
      allowedIntents: ["reject_consent"],
      expectedPhase: "before_consent",
    }));
  });

  it.each([
    ["not_applied", "click_not_applied"],
    ["uncertain", "click_uncertain"],
  ] as const)("la acción %s produce %s sin lecturas", async (actionStatus, expected) => {
    const h = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture());
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue(
      actionStatus === "uncertain"
        ? { status: "uncertain", causeCode: "consent_action_outcome_uncertain" }
        : { status: "not_applied", causeCode: "consent_control_stale" },
    );

    const causeCode = actionStatus === "uncertain" ? "consent_action_outcome_uncertain" : "consent_control_stale";
    await expect(createPublicAuditV2RejectAfterObserve()(contextOf(h))).resolves.toEqual({ status: expected, causeCode });
    expect(h.browserContext.cookies).not.toHaveBeenCalled();
  });

  it("tras un clic aplicado devuelve lecturas y solo las peticiones posteriores al clic", async () => {
    const h = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture());
    h.page.emit("request", fakeRequest("http://tracker.example.org/before.gif"));
    h.page.emit("requestfinished", fakeRequest("http://tracker.example.org/before.gif"));
    applyClickWithRequest(h, "http://ads.example.com/after.gif");

    const result = await createPublicAuditV2RejectAfterObserve(() => new Date("2026-12-17T10:00:00.000Z"))(contextOf(h));

    expect(result).toEqual({
      status: "applied",
      observedAt: "2026-12-17T10:00:00.000Z",
      cookies: [{ name: "ds_after", domain: "fixture.example.net", secure: false, httpOnly: true, sameSite: "lax", session: true, setBy: "unknown" }],
      webStorage: [],
      thirdPartyRequests: [{ hostname: "ads.example.com", resourceType: "image", statusCode: null, outcome: "pending", hasIdentifierParam: false }],
      pageLoad: "complete",
      pendingRequestCount: 0,
      clicked: { label: "Rechazar todo", mechanism: "first_layer", cmp: null },
    });
    expect(h.session.detach).toHaveBeenCalledTimes(1);
  });

  it("tras un clic aplicado añade la lectura F1 del panel LI solo si el paso la recibe", async () => {
    const h = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture());
    applyClickWithRequest(h, "http://ads.example.com/after.gif");
    const F1 = { status: "measured" as const, options: [{ semantics: "direct" as const, state: "inactive" as const }] };
    const withReading = await createPublicAuditV2RejectAfterObserve()({
      ...contextOf(h),
      readLegitimateInterestOptions: async () => F1,
    });
    expect(withReading).toEqual(expect.objectContaining({ status: "applied", legitimateInterestOptions: F1 }));

    applyClickWithRequest(h, "http://ads.example.com/after.gif");
    const withoutReading = await createPublicAuditV2RejectAfterObserve()(contextOf(h));
    expect(withoutReading).not.toHaveProperty("legitimateInterestOptions");
  });

  it("devuelve reading_failed si la lectura de cookies falla tras el clic", async () => {
    const h = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture());
    applyClickWithRequest(h, "http://ads.example.com/after.gif");
    h.browserContext.cookies.mockRejectedValue(new Error("boom"));

    await expect(createPublicAuditV2RejectAfterObserve()(contextOf(h))).resolves.toEqual({ status: "reading_failed" });
    expect(h.session.detach).toHaveBeenCalledTimes(1);
  });

  it("devuelve reading_failed sin presupuesto y no hace ningún clic", async () => {
    const h = harness();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture());

    await expect(createPublicAuditV2RejectAfterObserve()(contextOf(h, 0))).resolves.toEqual({ status: "reading_failed" });
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
  });

  describe("medición sin cookies tras rechazar", () => {
    const MEASURED: PublicAuditV2CookielessIdentifier = { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "google-analytics", proof: "stored" }] };

    it("añade la prueba «almacenado» solo tras un clic aplicado, leída después de la lectura posterior", async () => {
      const h = harness();
      vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture());
      applyClickWithRequest(h, "http://ads.example.com/after.gif");
      const order: string[] = [];
      const measure = vi.fn(async () => {
        order.push("measure");
        return MEASURED;
      });
      h.browserContext.cookies.mockImplementation(async () => {
        order.push("cookies");
        return [];
      });

      const result = await createPublicAuditV2RejectAfterObserve()({ ...contextOf(h), measureCookielessAfterReject: measure });

      expect(result).toEqual(expect.objectContaining({ status: "applied", cookielessIdentifier: MEASURED }));
      expect(measure).toHaveBeenCalledTimes(1);
      expect(order).toEqual(["cookies", "measure"]);
    });

    it.each([
      ["el control no se encuentra", null],
      ["el clic no se aplicó", "click_not_applied"],
    ] as const)("no mide cuando %s", async (_label, expected) => {
      const h = harness();
      const measure = vi.fn(async () => MEASURED);
      if (expected === null) {
        vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture({ nodes: [] }));
      } else {
        vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture());
        vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_stale" });
      }

      const result = await createPublicAuditV2RejectAfterObserve()({ ...contextOf(h), measureCookielessAfterReject: measure });

      expect(result.status).not.toBe("applied");
      expect(measure).not.toHaveBeenCalled();
    });

    it("no añade el campo cuando la medición no se pidió", async () => {
      const h = harness();
      vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture());
      applyClickWithRequest(h, "http://ads.example.com/after.gif");

      const result = await createPublicAuditV2RejectAfterObserve()(contextOf(h));

      expect(Object.hasOwn(result, "cookielessIdentifier")).toBe(false);
    });

    it("no mide si la lectura posterior al clic falla", async () => {
      const h = harness();
      vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue(capture());
      applyClickWithRequest(h, "http://ads.example.com/after.gif");
      h.browserContext.cookies.mockRejectedValue(new Error("boom"));
      const measure = vi.fn(async () => MEASURED);

      const result = await createPublicAuditV2RejectAfterObserve()({ ...contextOf(h), measureCookielessAfterReject: measure });

      expect(result).toEqual({ status: "reading_failed" });
      expect(measure).not.toHaveBeenCalled();
    });
  });
});
