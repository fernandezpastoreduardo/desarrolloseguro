import { describe, expect, it, vi } from "vitest";
import { PublicAuditV2BrowserRunFailedError } from "./public-audit-v2-browser-run-contract.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import {
  answerPublicAuditV2BrowserRequest,
  guardPublicAuditV2AfterRejectRequests,
  guardPublicAuditV2CookielessRequests,
  isPublicAuditV2BrowserRequestText,
  type PublicAuditV2BrowserObserve,
} from "./runtime-coordinator-public-audit-v2-browser.js";

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174020";

const observation: PublicAuditV2BrowserObservation = {
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0, observedAt: "2026-12-16T10:00:04.000Z",
  cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0,
};

function validInput(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    protocolVersion: 1,
    requestId: REQUEST_ID,
    targetUrl: "https://example.org/",
    budget: { timeoutMs: 120000, maxRequests: 1000, maxReceivedBytes: 67108864 },
    ...overrides,
  });
}

const TARGET_URL = "https://example.org/";
const capturedVisualEvidence = {
  url: TARGET_URL, capturedAt: "2026-12-16T10:00:00.000Z", equivalentLayer: false,
  images: [{ region: "bottom", jpegBase64: "/9j/AAAA" }, { region: "center", jpegBase64: "/9j/AAAA" }],
};
const observationWithVisualEvidence = {
  ...observation,
  consentStageCapture: {
    snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
    controlNodes: [],
    noticeProbe: { status: "read", observedMs: 6000, firstVisibleMs: null, withoutScrolling: null, options: [], unclassifiedOverlay: false, cookieFirstSeen: [] },
    visualEvidence: capturedVisualEvidence,
  },
} as unknown as PublicAuditV2BrowserObservation;

describe("isPublicAuditV2BrowserRequestText", () => {
  it("recognises only requests that carry a budget, so V1 requests keep their route", () => {
    expect(isPublicAuditV2BrowserRequestText(validInput())).toBe(true);
    expect(isPublicAuditV2BrowserRequestText(JSON.stringify({
      protocolVersion: 1, requestId: REQUEST_ID, hostname: "example.org", profileVersion: "transport-v1", targetUrl: null,
    }))).toBe(false);
    expect(isPublicAuditV2BrowserRequestText("not json")).toBe(false);
    expect(isPublicAuditV2BrowserRequestText("[1]")).toBe(false);
  });
});

describe("answerPublicAuditV2BrowserRequest", () => {
  it("answers one observation line correlated with the request", async () => {
    const observe = vi.fn<PublicAuditV2BrowserObserve>(async () => observation);

    const line = await answerPublicAuditV2BrowserRequest(validInput(), observe, new AbortController().signal);

    expect(observe).toHaveBeenCalledOnce();
    expect(observe.mock.calls[0][0]).toMatchObject({ requestId: REQUEST_ID, targetUrl: "https://example.org/" });
    expect(JSON.parse(line)).toEqual({ protocolVersion: 1, requestId: REQUEST_ID, observation });
  });

  it("does not run the observation for an input that breaks the contract and answers its closed codes", async () => {
    const observe = vi.fn(async () => observation);

    const line = await answerPublicAuditV2BrowserRequest(
      validInput({ proxyUrl: "http://attacker.example:3128" }),
      observe,
      new AbortController().signal,
    );

    expect(observe).not.toHaveBeenCalled();
    expect(JSON.parse(line)).toEqual({ protocolVersion: 1, failure: { codes: ["input_shape_invalid"] } });
  });

  it("keeps the codes of a run failure", async () => {
    const observe = vi.fn(async () => {
      throw new PublicAuditV2BrowserRunFailedError(["proxy_budget_exceeded"]);
    });

    const line = await answerPublicAuditV2BrowserRequest(validInput(), observe, new AbortController().signal);

    expect(JSON.parse(line)).toEqual({ protocolVersion: 1, failure: { codes: ["proxy_budget_exceeded"] } });
  });

  it("maps an aborted run to runtime_failed and any unknown error to browser_run_failed, without its message", async () => {
    const aborted = await answerPublicAuditV2BrowserRequest(
      validInput(),
      async () => { throw new Error("request_aborted"); },
      new AbortController().signal,
    );
    const unknown = await answerPublicAuditV2BrowserRequest(
      validInput(),
      async () => { throw new Error("/var/run/docker.sock: permission denied"); },
      new AbortController().signal,
    );

    expect(JSON.parse(aborted)).toEqual({ protocolVersion: 1, failure: { codes: ["runtime_failed"] } });
    expect(JSON.parse(unknown)).toEqual({ protocolVersion: 1, failure: { codes: ["browser_run_failed"] } });
    expect(unknown).not.toContain("docker");
  });
});

const AFTER_REJECT_OBSERVATION: PublicAuditV2BrowserObservation = {
  ...observation,
  afterReject: {
    status: "applied",
    observedAt: "2026-12-16T10:00:09.000Z",
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
    pageLoad: "complete",
    pendingRequestCount: 0,
  },
};

describe("paso 2a: afterReject en el coordinador", () => {
  it("passes an afterReject request through the answer and returns the observation that carries it", async () => {
    const observe = vi.fn<PublicAuditV2BrowserObserve>(async () => AFTER_REJECT_OBSERVATION);

    const line = await answerPublicAuditV2BrowserRequest(validInput({ afterReject: true }), observe, new AbortController().signal);

    expect(observe.mock.calls[0][0]).toMatchObject({ afterReject: true });
    expect(JSON.parse(line)).toEqual({ protocolVersion: 1, requestId: REQUEST_ID, observation: AFTER_REJECT_OBSERVATION });
  });

  it("with its flag on, forwards afterReject requests to the observation", async () => {
    const observe = vi.fn<PublicAuditV2BrowserObserve>(async () => AFTER_REJECT_OBSERVATION);
    const guarded = guardPublicAuditV2AfterRejectRequests(observe, true);

    const line = await answerPublicAuditV2BrowserRequest(validInput({ afterReject: true }), guarded, new AbortController().signal);

    expect(observe).toHaveBeenCalledOnce();
    expect(JSON.parse(line)).toMatchObject({ observation: { afterReject: { status: "applied" } } });
  });

  it("with its flag off, refuses afterReject with a closed code and never runs the observation", async () => {
    const observe = vi.fn<PublicAuditV2BrowserObserve>(async () => AFTER_REJECT_OBSERVATION);
    const guarded = guardPublicAuditV2AfterRejectRequests(observe, false);

    const line = await answerPublicAuditV2BrowserRequest(validInput({ afterReject: true }), guarded, new AbortController().signal);

    expect(observe).not.toHaveBeenCalled();
    expect(JSON.parse(line)).toEqual({ protocolVersion: 1, failure: { codes: ["after_reject_disabled"] } });
  });

  it("with its flag off, still answers requests without afterReject exactly as before", async () => {
    const observe = vi.fn<PublicAuditV2BrowserObserve>(async () => observation);
    const guarded = guardPublicAuditV2AfterRejectRequests(observe, false);

    const line = await answerPublicAuditV2BrowserRequest(validInput(), guarded, new AbortController().signal);

    expect(observe).toHaveBeenCalledOnce();
    expect(JSON.parse(line)).toEqual({ protocolVersion: 1, requestId: REQUEST_ID, observation });
  });
});

describe("guardPublicAuditV2CookielessRequests: medición sin cookies (C2a)", () => {
  const COOKIELESS_OBSERVATION: PublicAuditV2BrowserObservation = {
    ...observation,
    cookielessIdentifier: { status: "measured", completedProofs: ["stored", "repeated"], providers: [] },
  };

  it("with its flag on, forwards cookieless requests to the observation", async () => {
    const observe = vi.fn<PublicAuditV2BrowserObserve>(async () => COOKIELESS_OBSERVATION);
    const guarded = guardPublicAuditV2CookielessRequests(observe, true);

    const line = await answerPublicAuditV2BrowserRequest(validInput({ cookieless: true }), guarded, new AbortController().signal);

    expect(observe).toHaveBeenCalledOnce();
    expect(JSON.parse(line)).toMatchObject({ requestId: REQUEST_ID, observation: { cookielessIdentifier: { status: "measured" } } });
  });

  it("with its flag off, refuses cookieless requests with a closed code and never runs the observation", async () => {
    const observe = vi.fn<PublicAuditV2BrowserObserve>(async () => COOKIELESS_OBSERVATION);
    const guarded = guardPublicAuditV2CookielessRequests(observe, false);

    const line = await answerPublicAuditV2BrowserRequest(validInput({ cookieless: true }), guarded, new AbortController().signal);

    expect(observe).not.toHaveBeenCalled();
    expect(JSON.parse(line)).toEqual({ protocolVersion: 1, failure: { codes: ["cookieless_disabled"] } });
  });

  it("with its flag off, still answers requests without cookieless", async () => {
    const observe = vi.fn<PublicAuditV2BrowserObserve>(async () => COOKIELESS_OBSERVATION);
    const guarded = guardPublicAuditV2CookielessRequests(observe, false);

    await answerPublicAuditV2BrowserRequest(validInput(), guarded, new AbortController().signal);

    expect(observe).toHaveBeenCalledOnce();
  });
});

describe("progreso en curso del coordinador V2 (E-2)", () => {
  it("writes each phase line through the progress writer and returns the final line separately", async () => {
    const written: string[] = [];
    const observe = vi.fn<PublicAuditV2BrowserObserve>(async (_input, _signal, onPhase) => {
      onPhase?.({ stage: "capture", code: "completed" });
      onPhase?.({ stage: "consent", code: "started" });
      return observation;
    });

    const line = await answerPublicAuditV2BrowserRequest(validInput(), observe, new AbortController().signal, (progress) => written.push(progress));

    expect(written.map((progress) => JSON.parse(progress) as unknown)).toEqual([
      { protocolVersion: 1, requestId: REQUEST_ID, progress: { stage: "capture", code: "completed" } },
      { protocolVersion: 1, requestId: REQUEST_ID, progress: { stage: "consent", code: "started" } },
    ]);
    expect(JSON.parse(line)).toEqual({ protocolVersion: 1, requestId: REQUEST_ID, observation });
  });

  it("without a writer the observation gets no phase callback", async () => {
    const observe = vi.fn<PublicAuditV2BrowserObserve>(async (_input, _signal, onPhase) => {
      expect(onPhase).toBeUndefined();
      return observation;
    });

    await answerPublicAuditV2BrowserRequest(validInput(), observe, new AbortController().signal);
    expect(observe).toHaveBeenCalledOnce();
  });

  it("the guards pass the phase callback through unchanged", async () => {
    const onPhase = vi.fn();
    const observe = vi.fn<PublicAuditV2BrowserObserve>(async () => observation);

    await guardPublicAuditV2AfterRejectRequests(observe, true)({ requestId: REQUEST_ID } as never, new AbortController().signal, onPhase);
    await guardPublicAuditV2CookielessRequests(observe, true)({ requestId: REQUEST_ID } as never, new AbortController().signal, onPhase);

    expect(observe.mock.calls.map((call) => call[2])).toEqual([onPhase, onPhase]);
  });
});

describe("answerPublicAuditV2BrowserRequest: evidencia visual", () => {
  it("answers the images of a load when the request asked for them", async () => {
    const line = await answerPublicAuditV2BrowserRequest(
      validInput({ consentStage: true, visualEvidence: true }),
      async () => observationWithVisualEvidence,
      new AbortController().signal,
    );

    expect(JSON.parse(line)).toEqual({ protocolVersion: 1, requestId: REQUEST_ID, observation: observationWithVisualEvidence });
  });
});
