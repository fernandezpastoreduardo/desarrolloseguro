import { describe, expect, it, vi } from "vitest";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import {
  CONSENT_STAGE_LOAD_OPTIONS,
  consentStageLoadOf,
  observeConsentStageLoads,
} from "./public-audit-v2-consent-stage-loads.js";
import type { PublicAuditV2ConsentStageCapture } from "./public-audit-v2-consent-stage-transport.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";

const URL_TARGET = "https://example.org/";
const SNAPSHOT: PublicAuditV2NoticeSnapshot = { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] };
const CAPTURE: PublicAuditV2ConsentStageCapture = {
  snapshot: SNAPSHOT,
  controlNodes: [{ role: "button", text: "Rechazar", domId: null }],
};

const observation = (changes: Partial<PublicAuditV2BrowserObservation> = {}): PublicAuditV2BrowserObservation => ({
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0,
  observedAt: "2026-12-22T10:00:04.000Z", cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0, ...changes,
});

const signal = () => new AbortController().signal;

describe("observeConsentStageLoads", () => {
  it("runs exactly two loads in order, each with the consent-stage options only", async () => {
    const observe = vi.fn(async () => observation({ consentStageCapture: CAPTURE }));
    const result = await observeConsentStageLoads(observe, URL_TARGET, signal());
    expect(observe).toHaveBeenCalledTimes(2);
    expect(observe).toHaveBeenNthCalledWith(1, URL_TARGET, expect.any(AbortSignal), CONSENT_STAGE_LOAD_OPTIONS);
    expect(observe).toHaveBeenNthCalledWith(2, URL_TARGET, expect.any(AbortSignal), CONSENT_STAGE_LOAD_OPTIONS);
    expect(result.ok).toBe(true);
  });

  it("keeps the second load running when the first throws, and returns a closed diagnostic without the error text", async () => {
    let calls = 0;
    const observe = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error("internal detail with a cookie name");
      return observation({ consentStageCapture: CAPTURE });
    });
    const result = await observeConsentStageLoads(observe, URL_TARGET, signal());
    expect(observe).toHaveBeenCalledTimes(2);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("internal detail");
  });

  it("treats an observation outside the contract as a diagnostic", async () => {
    const observe = vi.fn(async () => ({ status: "unknown" }) as unknown as PublicAuditV2BrowserObservation);
    const result = await observeConsentStageLoads(observe, URL_TARGET, signal());
    expect(result.ok).toBe(false);
  });

  it("measures each load separately, also when one of them fails", async () => {
    let calls = 0;
    const observe = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error("boom");
      return observation({ consentStageCapture: CAPTURE });
    });
    const result = await observeConsentStageLoads(observe, URL_TARGET, signal());
    expect(result.durationsMs).toHaveLength(2);
    for (const duration of result.durationsMs) expect(duration).toBeGreaterThanOrEqual(0);
  });

  it("accepts a failed observation as a load: the glue publishes it as indeterminate", async () => {
    const observe = vi.fn(async () => observation({ status: "failed", failureCode: "navigation_timeout", observedAt: "2026-12-22T10:00:05.000Z" }));
    const result = await observeConsentStageLoads(observe, URL_TARGET, signal());
    expect(result.ok).toBe(true);
  });
});

describe("consentStageLoadOf", () => {
  it("takes the snapshot and the control nodes from the capture and marks the load as clean and passive", () => {
    const load = consentStageLoadOf(observation({ consentStageCapture: CAPTURE }));
    expect(load.snapshot).toEqual(CAPTURE.snapshot);
    expect(load.controlNodes).toEqual(CAPTURE.controlNodes);
    expect(load.cleanProfile).toBe(true);
    expect(load.passiveObservation).toBe(true);
    expect(load.viewport).toEqual({ width: 1350, height: 940 });
  });

  it("marks the storage read complete only when observed and no cookie or storage entry was unread (D4, spec 21)", () => {
    expect(consentStageLoadOf(observation({ unreadEntries: 0 })).storageReadComplete).toBe(true);
    expect(consentStageLoadOf(observation({ unreadEntries: 1 })).storageReadComplete).toBe(false);
    expect(
      consentStageLoadOf(observation({ status: "failed", failureCode: "navigation_timeout", unreadEntries: 0 })).storageReadComplete,
    ).toBe(false);
  });

  it("does not treat gate-blocked requests or duplicates as unread storage (spec 21, criterios 1 y 2)", () => {
    // Una petición bloqueada cuenta en discardedEntries pero no es una lectura de cookies ni de almacenamiento.
    expect(consentStageLoadOf(observation({ discardedEntries: 3, unreadEntries: 0 })).storageReadComplete).toBe(true);
  });

  it("treats an observation without unreadEntries as not complete (spec 21, criterio 5)", () => {
    const withoutCount = { ...observation(), unreadEntries: undefined } as unknown as PublicAuditV2BrowserObservation;
    expect(consentStageLoadOf(withoutCount).storageReadComplete).toBe(false);
  });

  it("leaves the snapshot undefined when the capture is a read failure", () => {
    const load = consentStageLoadOf(observation({ consentStageCapture: { readFailure: "observation_read_failed" } }));
    expect(load.snapshot).toBeUndefined();
    expect(load.controlNodes).toEqual([]);
  });

  it("leaves the snapshot undefined when no capture was requested or returned", () => {
    const load = consentStageLoadOf(observation());
    expect(load.snapshot).toBeUndefined();
    expect(load.controlNodes).toEqual([]);
  });

  describe("third load when the first two see different state", () => {
    const withKey = (keyName: string) => observation({
      consentStageCapture: CAPTURE,
      webStorage: [{ storageKind: "local_storage", keyName, hostname: "example.org" }],
    });
    const withCookie = () => observation({
      consentStageCapture: CAPTURE,
      cookies: [{ name: "_sa", domain: "example.org", secure: true, httpOnly: false, sameSite: "lax", session: false, setBy: "unknown" }],
    });
    const run = async (seen: PublicAuditV2BrowserObservation[]) => {
      let index = 0;
      const observe = vi.fn(async () => seen[Math.min(index++, seen.length - 1)] as PublicAuditV2BrowserObservation);
      const result = await observeConsentStageLoads(observe, URL_TARGET, signal());
      return { observe, result };
    };

    it("runs only two loads when they agree", async () => {
      const { observe } = await run([withKey("theme"), withKey("theme")]);
      expect(observe).toHaveBeenCalledTimes(2);
    });

    it("keeps the two loads that agree when one of them simply did not see a late key", async () => {
      const { observe, result } = await run([observation({ consentStageCapture: CAPTURE }), withKey("theme"), withKey("theme")]);
      expect(observe).toHaveBeenCalledTimes(3);
      expect(result.ok && result.loads.map((load) => load.browser.webStorage?.length)).toEqual([1, 1]);
    });

    it("never discards a load that saw more: a cookie seen in a single load stays a discordance", async () => {
      const { observe, result } = await run([withCookie(), observation({ consentStageCapture: CAPTURE }), observation({ consentStageCapture: CAPTURE })]);
      expect(observe).toHaveBeenCalledTimes(3);
      expect(result.ok && result.loads.map((load) => load.browser.cookies?.length)).toEqual([1, 0]);
    });

    it("keeps the first two loads when the third agrees with neither", async () => {
      const { result } = await run([withKey("a"), withKey("b"), withKey("c")]);
      expect(result.ok && result.loads.map((load) => load.browser.webStorage?.[0]?.keyName)).toEqual(["a", "b"]);
    });
  });
});
