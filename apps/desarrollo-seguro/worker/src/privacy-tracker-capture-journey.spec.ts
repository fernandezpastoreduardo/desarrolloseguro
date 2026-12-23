import { describe, expect, it, vi } from "vitest";
import type { Page, Request } from "playwright";
import { parsePrivacyBrowserObservation } from "./privacy-browser-contract.js";
import type { PrivacyBrowserObservation } from "./privacy-browser-observer.js";
import { observePrivacyAndPerformance } from "./privacy-browser-observation.js";
import { PrivacyRequestTimeline } from "./privacy-request-timeline.js";
import { recognizeObservationTrackerRequests } from "./privacy-tracker-observation-recognition.js";
import { resolvePublicAuditV2TrackerCaptureEnabled } from "./privacy-tracker-capture-config.js";

/**
 * Recorrido T4: timeline → serialización → contrato (`parsePrivacyBrowserObservation`) → reconocimiento.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-capture-wiring.md
 */
const EXPECTED = { requestId: "123e4567-e89b-42d3-a456-426614174000", hostname: "talentoypersonas.com" };
const FLAG = "DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED";
const REQUESTS = [
  "https://c.bing.com/c.gif?vid=visitor-secret&Red3=1",
  "https://data.adobedc.net/b/ss/rsid/1/x?mid=ecid-secret",
  "https://example.com/plain?vid=ignored",
];

describe("tracker capture journey (timeline → contract → recognition)", () => {
  it("with the flag on, recognizes the approved rules after the contract and leaks no values", async () => {
    const enabled = resolvePublicAuditV2TrackerCaptureEnabled({ [FLAG]: "true" });
    const observation = parsed(await capture({ trackerCapture: enabled }));
    const recognitions = recognizeObservationTrackerRequests(observation, { enabled });
    expect(recognitions.map((item) => item.hostname)).toEqual(["c.bing.com", "data.adobedc.net"]);
    expect(recognitions[0]?.microsoftAds).toMatchObject({ confidence: "high" });
    expect(recognitions[1]?.adobeAnalytics).toMatchObject({ status: "confirmed", identifierTypes: ["ecid"] });
    const serialized = JSON.stringify({ observation, recognitions });
    expect(serialized).not.toContain("visitor-secret");
    expect(serialized).not.toContain("ecid-secret");
    expect(serialized).not.toContain("secret");
  });

  it("with the flag off (default), the event has no new field and recognition is empty", async () => {
    const enabled = resolvePublicAuditV2TrackerCaptureEnabled({});
    const events = await capture({ trackerCapture: enabled });
    for (const event of events) expect(event).not.toHaveProperty("trackerQueryParams");
    const observation = parsed(events);
    expect(recognizeObservationTrackerRequests(observation, { enabled })).toEqual([]);
  });

  it("rejects a tampered parameter name at the contract instead of dropping it silently", async () => {
    const events = await capture({ trackerCapture: true });
    events[0] = { ...events[0], trackerQueryParams: ["email"] } as typeof events[number];
    expect(() => parsed(events)).toThrow("executor_response_invalid");
  });

  it("the executor passes the flag into the observation and fails on an invalid flag value", async () => {
    const observePrivacy = vi.fn(async () => ({ status: "unknown" }) as unknown as PrivacyBrowserObservation);
    await observePrivacyAndPerformance(
      { protocolVersion: 1, requestId: EXPECTED.requestId, hostname: EXPECTED.hostname },
      {
        proxyUrl: "http://privacy-egress:3128",
        trackerCapture: resolvePublicAuditV2TrackerCaptureEnabled({ [FLAG]: "true" }),
        observePrivacy,
      },
    );
    expect(observePrivacy).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ trackerCapture: true }));
    expect(() => resolvePublicAuditV2TrackerCaptureEnabled({ [FLAG]: "yes" })).toThrow("public_audit_v2_tracker_capture_flag_invalid");
  });
});

/** Captura las peticiones sintéticas con el timeline real y devuelve sus eventos ya saneados. */
async function capture(options: { trackerCapture: boolean }): Promise<Array<Record<string, unknown>>> {
  const timeline = new PrivacyRequestTimeline(options);
  const listeners = new Map<string, ((value: never) => void)[]>();
  const page = {
    on: (event: string, listener: (value: never) => void) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    },
  } as unknown as Page;
  timeline.attach(page);
  for (const url of REQUESTS) {
    for (const listener of listeners.get("request") ?? []) listener(makeRequest(url) as never);
  }
  const { events } = await timeline.snapshot();
  return JSON.parse(JSON.stringify(events)) as Array<Record<string, unknown>>;
}

/** Envuelve los eventos en una observación con la forma mínima que valida el contrato y la pasa por él. */
function parsed(events: Array<Record<string, unknown>>): PrivacyBrowserObservation {
  const flow = (networkRequests: Array<Record<string, unknown>>, consentPromptDetected = false) => ({
    phaseEvidence: { beforeChoice: null, afterChoice: null, afterReload: null, networkRequests },
    cookiesAfterChoice: [],
    storageKeysAfterChoice: [],
    signalHostsAfterChoice: [],
    completedHostsAfterChoice: [],
    rejectCandidatesEvaluated: 0,
    consentPromptDetected,
  });
  return parsePrivacyBrowserObservation({
    protocolVersion: 1,
    ...EXPECTED,
    status: "partial",
    bannerDetected: false,
    candidatesEvaluated: 0,
    initial: flow(events),
    accept: flow([]),
    reject: flow([]),
    vendorControls: [],
    thirdPartyRequestHosts: [],
  }, EXPECTED);
}

function makeRequest(url: string): Request {
  return {
    url: () => url,
    redirectedFrom: () => null,
    allHeaders: vi.fn().mockResolvedValue({}),
    method: () => "GET",
    resourceType: () => "document",
  } as unknown as Request;
}
