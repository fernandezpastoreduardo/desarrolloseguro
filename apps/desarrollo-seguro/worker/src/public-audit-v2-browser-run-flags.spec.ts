import { describe, expect, it } from "vitest";
import { createPublicAuditV2BrowserCoordinatorClient } from "./public-audit-v2-browser-coordinator-client.js";
import { runPublicAuditV2BrowserExecutor } from "./public-audit-v2-browser-executor-entrypoint.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import {
  PublicAuditV2BrowserRunFailedError, type PublicAuditV2BrowserRunInput, serializePublicAuditV2BrowserRunInput,
} from "./public-audit-v2-browser-run-contract.js";
import { publishPublicAuditV2Transparency } from "./public-audit-v2-transparency-stage.js";
import { answerPublicAuditV2BrowserRequest } from "./runtime-coordinator-public-audit-v2-browser.js";

/**
 * Cada bandera de la petición de observación cruza varios saltos (cliente, coordinador, ejecutor). Aquí se encadenan los
 * reales: el navegador falso solo entrega el dato de las banderas que recibe, y cada salto rechaza lo que sobra o falta.
 * Si un salto olvida una bandera, falla. `Record<Flag, …>` obliga a añadir aquí toda bandera nueva (tsc).
 */
type Flag = Exclude<keyof PublicAuditV2BrowserRunInput,
  "protocolVersion" | "requestId" | "targetUrl" | "budget" | "jobId" | "performance" | "accessibility">;

const TARGET_URL = "https://example.org/";
const AT = "2026-12-16T10:00:04.000Z";
const emptyLists = { cookies: [], webStorage: [], thirdPartyRequests: [] };
const base = {
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0,
  observedAt: AT, ...emptyLists, discardedEntries: 0, unreadEntries: 0,
};
const capture = {
  snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
  controlNodes: [],
  noticeProbe: { status: "read", observedMs: 6000, firstVisibleMs: null, withoutScrolling: null, options: [], unclassifiedOverlay: false, cookieFirstSeen: [] },
};
const visualEvidence = {
  url: TARGET_URL, capturedAt: AT, equivalentLayer: false,
  images: [{ region: "bottom", jpegBase64: "/9j/AAAA" }, { region: "center", jpegBase64: "/9j/AAAA" }],
};

type Case = { requires?: Flag[]; part: Record<string, unknown> };
const CASES: Record<Flag, Case> = {
  afterReject: { part: { afterReject: { status: "applied", observedAt: AT, ...emptyLists, pageLoad: "complete", pendingRequestCount: 0 } } },
  cookieless: { part: { cookielessIdentifier: { status: "measured", completedProofs: ["stored", "repeated"], providers: [] } } },
  legitimateInterestOptions: { part: { legitimateInterestOptions: { status: "not_evaluable", reason: "panel_not_found" } } },
  consentStage: { part: { consentStageCapture: capture } },
  visualEvidence: { requires: ["consentStage"], part: { consentStageCapture: { ...capture, visualEvidence } } },
  clarityEvidence: { requires: ["consentStage"], part: { consentStageCapture: capture, clarityEvidence: [{
    url: "https://k.clarity.ms/collect", method: "POST", requestedAt: AT, elapsedMs: 1, bodySha256: "a".repeat(64), bodyBytes: 1,
    fieldNames: [], ids: { user: null, session: null }, sample: null, clarityVersion: null, noticeFirstVisibleMs: null,
    noticeRelation: "before_notice_visible", browserVersion: "lab", trustedInputEvents: 0,
  }] } },
  transparency: { part: { transparency: publishPublicAuditV2Transparency(null, null, AT, () => undefined) } },
};

/** Lo que entrega el navegador falso: solo lo que sus opciones piden. */
function observationFor(options: Record<string, unknown>): PublicAuditV2BrowserObservation {
  const asked: Record<Flag, boolean> = {
    afterReject: options.afterObserve !== undefined,
    cookieless: options.cookieless !== undefined,
    legitimateInterestOptions: options.legitimateInterestOptions === true,
    consentStage: options.consentStage === true,
    visualEvidence: options.visualEvidence === true,
    clarityEvidence: options.clarityEvidence === true,
    transparency: options.transparency === true,
  };
  return Object.assign({ ...base }, ...(Object.keys(CASES) as Flag[]).filter((flag) => asked[flag]).map((flag) => CASES[flag].part));
}

async function roundTrip(flags: Flag[]): Promise<PublicAuditV2BrowserObservation> {
  const client = createPublicAuditV2BrowserCoordinatorClient({
    exchange: (request: string) => answerPublicAuditV2BrowserRequest(request, async (input) => {
      let line = "";
      await runPublicAuditV2BrowserExecutor({
        readInput: async () => serializePublicAuditV2BrowserRunInput(input),
        writeLine: (written) => { line = written; },
        proxyUrl: "http://proxy:3128",
        createAfterObserve: () => async () => { throw new Error("unused"); },
        observe: async (options) => observationFor(options as unknown as Record<string, unknown>),
        measurePerformance: async () => [],
      });
      const answer = JSON.parse(line) as { observation?: PublicAuditV2BrowserObservation; failure?: { codes: never[] } };
      if (answer.observation === undefined) throw new PublicAuditV2BrowserRunFailedError(answer.failure!.codes);
      return answer.observation;
    }, new AbortController().signal),
  });
  return client.observe(TARGET_URL, new AbortController().signal, Object.fromEntries(flags.map((flag) => [flag, true])));
}

describe("banderas de la petición de observación, de extremo a extremo", () => {
  it.each(Object.keys(CASES) as Flag[])("%s llega al navegador y su dato vuelve al worker", async (flag) => {
    const flags = [flag, ...(CASES[flag].requires ?? [])];

    await expect(roundTrip(flags)).resolves.toMatchObject(CASES[flag].part);
  });
});
