import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";
import type { BrowserContext, Page } from "playwright";

const capture = vi.hoisted(() => ({ run: vi.fn<(options: unknown) => Promise<unknown>>() }));
vi.mock("./public-audit-consent-ui-capture-v1.js", () => ({
  capturePublicAuditConsentUiV1: (options: unknown) => capture.run(options),
}));

import { captureConsentStageForLoad, type ConsentStageCaptureInput } from "./public-audit-v2-consent-stage-capture-executor.js";

const SNAPSHOT: PublicAuditV2NoticeSnapshot = {
  truncation: null,
  tcfApiPresent: false,
  scopes: [{ kind: "document", nodes: [{ tag: "div", labelText: "Aceptar" }] }],
};

function captured(overrides: Partial<PublicAuditConsentUiCaptureV1> = {}): PublicAuditConsentUiCaptureV1 {
  return {
    status: "complete",
    causeCode: null,
    phase: "before_consent",
    viewport: { width: 1350, height: 940 },
    screenshot: null,
    nodes: [
      { role: "button", text: "Aceptar", states: {}, domId: "onetrust-accept-btn-handler" },
      { role: "link", text: "Configurar", states: {} },
    ],
    ...overrides,
  };
}

/** Contexto de prueba: solo `newCDPSession`, con la sesión que registra si se separó (`detach`). */
function harness(options: { newCDPSession?: () => Promise<unknown> } = {}) {
  const session = { detach: vi.fn(async () => undefined) };
  const newCDPSession = vi.fn(options.newCDPSession ?? (async () => session));
  const context = { newCDPSession } as unknown as BrowserContext;
  return { context, newCDPSession, session };
}

/**
 * Página simulada con dos lecturas en orden: la primera es la de ancestros de los controles (criterio Q13) y responde
 * «sin ancestros» para el control de prueba; la segunda es la que la prueba indique (enlaces de la portada).
 */
function sequencedPage(second: (...args: unknown[]) => Promise<unknown>): Page {
  let call = 0;
  const evaluate = vi.fn((...args: unknown[]) => {
    call += 1;
    return call === 1 ? Promise.resolve({ "onetrust-accept-btn-handler": [] }) : second(...args);
  });
  return { evaluate } as unknown as Page;
}

function input(context: BrowserContext, overrides: { snapshot?: PublicAuditV2NoticeSnapshot; noSnapshot?: boolean; signal?: AbortSignal } = {}): ConsentStageCaptureInput {
  return {
    page: sequencedPage(async () => null),
    context,
    snapshot: overrides.noSnapshot === true ? undefined : (overrides.snapshot ?? SNAPSHOT),
    signal: overrides.signal ?? new AbortController().signal,
  };
}

describe("consent stage capture in the executor (T2b, tarea 2)", () => {
  beforeEach(() => {
    capture.run.mockReset();
  });

  it("returns the snapshot with the control nodes of a complete capture, and closes the session", async () => {
    capture.run.mockResolvedValue(captured());
    const { context, session } = harness();
    const result = await captureConsentStageForLoad(input(context));
    expect(result).toEqual({
      snapshot: SNAPSHOT,
      controlNodes: [
        { role: "button", text: "Aceptar", domId: "onetrust-accept-btn-handler", consentContainer: false },
        { role: "link", text: "Configurar", domId: null, consentContainer: null },
      ],
    });
    expect(session.detach).toHaveBeenCalledTimes(1);
  });

  it("normalizes control names with line breaks and indentation before they reach the validator", async () => {
    capture.run.mockResolvedValue(captured({ nodes: [{ role: "button", text: "\n              \n  Para personas\n   ", states: {} }] }));
    const { context } = harness();
    const result = await captureConsentStageForLoad(input(context));
    expect(result).toEqual({
      snapshot: SNAPSHOT,
      controlNodes: [{ role: "button", text: "Para personas", domId: null }],
    });
  });

  it("requests the reject-controls projection with identifiers and without a screenshot", async () => {
    capture.run.mockResolvedValue(captured());
    const { context } = harness();
    await captureConsentStageForLoad(input(context));
    expect(capture.run).toHaveBeenCalledWith(expect.objectContaining({
      phase: "before_consent", includeDomIds: true, includeScreenshot: false, projection: "reject_controls",
    }));
  });

  it("reports a read failure without a snapshot, and does not open a session", async () => {
    const { context, newCDPSession } = harness();
    const result = await captureConsentStageForLoad(input(context, { noSnapshot: true }));
    expect(result).toEqual({ readFailure: "observation_read_failed" });
    expect(newCDPSession).not.toHaveBeenCalled();
  });

  it("reports a read failure when the control capture is not complete, instead of publishing partial nodes", async () => {
    capture.run.mockResolvedValue(captured({ status: "incomplete", causeCode: "capture_budget_exceeded" }));
    const { context, session } = harness();
    expect(await captureConsentStageForLoad(input(context))).toEqual({ readFailure: "observation_read_failed" });
    expect(session.detach).toHaveBeenCalledTimes(1);
  });

  it("reports a read failure when a node role is outside the reject-controls projection", async () => {
    capture.run.mockResolvedValue(captured({ nodes: [{ role: "checkbox", text: "Aceptar", states: {} }] }));
    const { context } = harness();
    expect(await captureConsentStageForLoad(input(context))).toEqual({ readFailure: "observation_read_failed" });
  });

  it("reports a read failure when the browser cannot open the session, without throwing", async () => {
    const { context } = harness({ newCDPSession: async () => { throw new Error("session_unavailable"); } });
    expect(await captureConsentStageForLoad(input(context))).toEqual({ readFailure: "observation_read_failed" });
  });

  it("propagates an external cancellation instead of turning it into a read failure", async () => {
    const controller = new AbortController();
    controller.abort();
    const { context } = harness({ newCDPSession: async () => { throw new Error("aborted"); } });
    await expect(captureConsentStageForLoad(input(context, { signal: controller.signal }))).rejects.toThrow("aborted");
  });
});

describe("policy links in the consent stage capture (T2b, tarea 3b-5a)", () => {
  /** Página de prueba: `evaluate` devuelve lo que la prueba indique (lo que vería el script del navegador). */
  function pageWith(evaluate: (...args: unknown[]) => Promise<unknown>) {
    return sequencedPage(evaluate);
  }

  function withPage(page: Page, context: BrowserContext, signal?: AbortSignal): ConsentStageCaptureInput {
    return { page, context, snapshot: SNAPSHOT, signal: signal ?? new AbortController().signal };
  }

  beforeEach(() => {
    capture.run.mockReset();
    capture.run.mockResolvedValue(captured());
  });

  it("removes query, fragment and credentials from every link and keeps the closed location", async () => {
    const page = pageWith(async () => [
      { href: "https://example.org/politica-de-cookies?id=42#x", text: "Política de cookies", location: "footer" },
      { href: "https://user:pw@cmp.example.net/cookies", text: "Cookies", location: "notice" },
    ]);
    const { context } = harness();
    const result = await captureConsentStageForLoad(withPage(page, context));
    expect(result).toMatchObject({
      policyLinks: [
        { href: "https://example.org/politica-de-cookies", text: "Política de cookies", location: "footer" },
        { href: "https://cmp.example.net/cookies", text: "Cookies", location: "notice" },
      ],
    });
  });

  it("leaves policyLinks absent when the browser script reports too many or too long links", async () => {
    const { context } = harness();
    const result = await captureConsentStageForLoad(withPage(pageWith(async () => null), context));
    expect(result).toEqual({ snapshot: SNAPSHOT, controlNodes: [{ role: "button", text: "Aceptar", domId: "onetrust-accept-btn-handler", consentContainer: false }, { role: "link", text: "Configurar", domId: null, consentContainer: null }] });
    expect(result).not.toHaveProperty("policyLinks");
  });

  it("keeps the snapshot and the control nodes when the link read throws, without the error text", async () => {
    const { context } = harness();
    const result = await captureConsentStageForLoad(withPage(pageWith(async () => { throw new Error("secret page detail"); }), context));
    expect(result).toHaveProperty("snapshot");
    expect(result).toHaveProperty("controlNodes");
    expect(result).not.toHaveProperty("policyLinks");
    expect(JSON.stringify(result)).not.toContain("secret page detail");
  });

  it("propagates a cancellation while reading the links", async () => {
    const controller = new AbortController();
    controller.abort();
    const { context } = harness();
    await expect(captureConsentStageForLoad(withPage(pageWith(async () => { throw new Error("aborted"); }), context, controller.signal))).rejects.toThrow("aborted");
  });
});
