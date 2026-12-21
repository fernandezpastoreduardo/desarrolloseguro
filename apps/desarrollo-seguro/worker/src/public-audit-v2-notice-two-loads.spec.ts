import { describe, expect, it } from "vitest";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { clearPage } from "./public-audit-v2-notice-fixtures.js";
import { runPublicAuditV2NoticeTwoLoads, type ObserveBeforeChoiceFn } from "./public-audit-v2-notice-two-loads.js";

const BASE: PublicAuditV2BrowserObservation = {
  status: "observed",
  failureCode: null,
  requestedHostname: "site.example.es",
  observedAt: "2026-12-21T10:00:00.000Z",
  pageLoad: "complete",
  pendingRequestCount: 0,
  cookies: [],
  webStorage: [],
  thirdPartyRequests: [],
  discardedEntries: 0,
};

const signal = new AbortController().signal;
const target = "http://site.example.es/";

/** Observación sintética que entrega el snapshot a través del hook, como hace la observación real. */
function observeWith(snapshot: "clear" | "none" | "failed"): ObserveBeforeChoiceFn {
  return async (options) => {
    if (snapshot === "failed") {
      return { ...BASE, status: "failed", failureCode: "navigation_timeout", pageLoad: null, pendingRequestCount: null };
    }
    if (snapshot === "clear") options.noticeSnapshot?.onSnapshot(clearPage());
    return BASE;
  };
}

describe("runPublicAuditV2NoticeTwoLoads", () => {
  it("is off by default: it opens no load and returns not_run", async () => {
    let calls = 0;
    const result = await runPublicAuditV2NoticeTwoLoads({
      targetUrl: target,
      proxyUrl: "http://127.0.0.1:9",
      signal,
      observe: async () => {
        calls += 1;
        return BASE;
      },
    });

    expect(calls).toBe(0);
    expect(result.status).toBe("not_run");
    expect(result.loads).toEqual([]);
  });

  it("is off when the flag is explicitly false", async () => {
    let calls = 0;
    const result = await runPublicAuditV2NoticeTwoLoads({
      enabled: false,
      targetUrl: target,
      proxyUrl: "http://127.0.0.1:9",
      signal,
      observe: async () => {
        calls += 1;
        return BASE;
      },
    });

    expect(calls).toBe(0);
    expect(result.status).toBe("not_run");
  });

  it("runs two independent loads and compares them", async () => {
    let calls = 0;
    const observe: ObserveBeforeChoiceFn = async (options) => {
      calls += 1;
      return observeWith("clear")(options);
    };
    const result = await runPublicAuditV2NoticeTwoLoads({ enabled: true, targetUrl: target, proxyUrl: "http://127.0.0.1:9", signal, observe });

    expect(calls).toBe(2);
    expect(result.status).toBe("measured");
    expect(result.deterministic).toBe("absent_untruncated");
    expect(result.loads).toHaveLength(2);
  });

  it("does not measure when one load fails, and reports its cause without defaults", async () => {
    let calls = 0;
    const observe: ObserveBeforeChoiceFn = async (options) => {
      calls += 1;
      return calls === 1 ? observeWith("clear")(options) : observeWith("failed")(options);
    };
    const result = await runPublicAuditV2NoticeTwoLoads({ enabled: true, targetUrl: target, proxyUrl: "http://127.0.0.1:9", signal, observe });

    expect(result.status).toBe("not_measured");
    expect(result.deterministic).toBeNull();
    expect(result.facts.loadsConcordant).toBeNull();
    expect(result.loads.some((load) => !load.measured && load.cause === "navigation_timeout")).toBe(true);
  });

  it("does not measure when a load finishes without delivering a snapshot", async () => {
    const result = await runPublicAuditV2NoticeTwoLoads({
      enabled: true,
      targetUrl: target,
      proxyUrl: "http://127.0.0.1:9",
      signal,
      observe: observeWith("none"),
    });

    expect(result.status).toBe("not_measured");
    expect(result.loads).toEqual([{ measured: false, cause: "snapshot_missing" }, { measured: false, cause: "snapshot_missing" }]);
  });
});
