import { describe, expect, it } from "vitest";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { clearPage, bannerWithRejectControl, truncatedClearPage } from "./public-audit-v2-notice-fixtures.js";
import {
  compareNoticeLoads,
  notRunNoticeTwoLoads,
  toAbsenceEvidenceFacts,
  type NoticeLoadReading,
  type NoticeLoadMeasurement,
} from "./public-audit-v2-notice-two-loads-compare.js";
import { readNoticeLoad } from "./public-audit-v2-notice-two-loads-load-reading.js";
import { combinePublicAuditV2Absence } from "./public-audit-v2-absence-combiner.js";

const SITE = "site.example.es";
const ZERO_COUNT = { total: 0, byCategory: { analytics: 0, advertising: 0, heatmap: 0, social: 0 } } as const;
const ONE_ANALYTICS = { total: 1, byCategory: { analytics: 1, advertising: 0, heatmap: 0, social: 0 } } as const;

function measured(overrides: Partial<NoticeLoadMeasurement> = {}): NoticeLoadReading {
  return {
    measured: true,
    measurement: {
      pageLoad: "complete",
      truncation: null,
      noticeState: "absent_untruncated",
      nonExempt: ONE_ANALYTICS,
      ...overrides,
    },
  };
}

const NOT_MEASURED: NoticeLoadReading = { measured: false, cause: "navigation_timeout" };

function observed(overrides: Partial<PublicAuditV2BrowserObservation> = {}): PublicAuditV2BrowserObservation {
  return {
    status: "observed",
    failureCode: null,
    requestedHostname: SITE,
    observedAt: "2026-12-21T10:00:00.000Z",
    pageLoad: "complete",
    pendingRequestCount: 0,
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
    discardedEntries: 0, unreadEntries: 0,
    ...overrides,
  };
}

const ANALYTICS_COOKIE = { name: "_ga", domain: SITE, secure: false, httpOnly: false, sameSite: "lax" as const, session: true, setBy: "unknown" as const };
const TECHNICAL_COOKIE = { ...ANALYTICS_COOKIE, name: "PHPSESSID" };

describe("compareNoticeLoads", () => {
  it("returns not_run with every fact unmeasured when the option is off", () => {
    const result = notRunNoticeTwoLoads();

    expect(result.status).toBe("not_run");
    expect(result.deterministic).toBeNull();
    expect(result.captureLocation).toBeNull();
    expect(result.loads).toEqual([]);
    expect(Object.values(result.facts).every((value) => value === null)).toBe(true);
    expect(toAbsenceEvidenceFacts(result)).toBeNull();
  });

  it("measures every fact as accredited when both loads are concordant, complete and absent", () => {
    const result = compareNoticeLoads([measured(), measured()]);

    expect(result.status).toBe("measured");
    expect(result.deterministic).toBe("absent_untruncated");
    expect(result.captureLocation).toBe("EU");
    expect(result.facts).toEqual({
      cleanProfile: true,
      completeObservation: true,
      noticeConcordant: true,
      nonExemptConcordant: true,
      loadsConcordant: true,
      declaredLocation: true,
      publishableEvidence: true,
      nonExemptCookiesBeforeChoice: 1,
    });
    expect(toAbsenceEvidenceFacts(result)).toEqual({
      cleanProfile: true,
      completeObservation: true,
      loadsConcordant: true,
      declaredLocation: true,
      publishableEvidence: true,
      nonExemptCookiesBeforeChoice: 1,
    });
  });

  it("declares discordant_loads when the notice state differs between loads (E3)", () => {
    const result = compareNoticeLoads([measured(), measured({ noticeState: "notice_present_recognized" })]);

    expect(result.status).toBe("discordant_loads");
    expect(result.deterministic).toBe("discordant_loads");
    expect(result.facts.noticeConcordant).toBe(false);
    expect(result.facts.loadsConcordant).toBe(false);
    expect(result.facts.completeObservation).toBe(true);
  });

  it("declares discordant_loads when the non-exempt counts differ by category (E4)", () => {
    const result = compareNoticeLoads([measured(), measured({ nonExempt: ZERO_COUNT })]);

    expect(result.status).toBe("discordant_loads");
    expect(result.facts.nonExemptConcordant).toBe(false);
    expect(result.facts.noticeConcordant).toBe(true);
    expect(result.facts.loadsConcordant).toBe(false);
  });

  it("marks the observation incomplete when a load is truncated, without changing concordance", () => {
    const result = compareNoticeLoads([measured({ truncation: "tree", noticeState: "not_evaluable_truncated" }), measured({ truncation: "tree", noticeState: "not_evaluable_truncated" })]);

    expect(result.status).toBe("measured");
    expect(result.facts.completeObservation).toBe(false);
    expect(result.facts.loadsConcordant).toBe(true);
  });

  it("marks the observation incomplete when a load did not reach a complete page load", () => {
    const result = compareNoticeLoads([measured({ pageLoad: "incomplete" }), measured()]);

    expect(result.facts.completeObservation).toBe(false);
  });

  it("keeps every fact that needs both loads unmeasured when one load failed, without defaults", () => {
    const result = compareNoticeLoads([measured(), NOT_MEASURED]);

    expect(result.status).toBe("not_measured");
    expect(result.deterministic).toBeNull();
    expect(result.facts).toEqual({
      cleanProfile: null,
      completeObservation: null,
      noticeConcordant: null,
      nonExemptConcordant: null,
      loadsConcordant: null,
      declaredLocation: true,
      publishableEvidence: true,
      nonExemptCookiesBeforeChoice: null,
    });
    expect(result.loads).toEqual([measured(), NOT_MEASURED]);
    expect(toAbsenceEvidenceFacts(result)).toBeNull();
  });

  it("reports snapshot_missing as the cause of an unmeasured load", () => {
    const result = compareNoticeLoads([{ measured: false, cause: "snapshot_missing" }, measured()]);

    expect(result.status).toBe("not_measured");
    expect(result.loads[0]).toEqual({ measured: false, cause: "snapshot_missing" });
  });

  it("feeds the LV4 combiner with the measured facts and never with discordant_loads", () => {
    const result = compareNoticeLoads([measured(), measured()]);
    const facts = toAbsenceEvidenceFacts(result);
    expect(facts).not.toBeNull();
    const combined = combinePublicAuditV2Absence({
      deterministic: "absent_untruncated",
      trackingStorageBeforeChoice: true,
      facts: facts!,
      visual: { status: "not_run" },
    });
    expect(combined.status).toBe("not_run");
  });
});

describe("readNoticeLoad", () => {
  it("reads a clean page with a recognized analytics cookie as absent, counting only the category", () => {
    const reading = readNoticeLoad(observed({ cookies: [ANALYTICS_COOKIE] }), clearPage());

    expect(reading).toEqual({
      measured: true,
      measurement: { pageLoad: "complete", truncation: null, noticeState: "absent_untruncated", nonExempt: ONE_ANALYTICS },
    });
  });

  it("does not count technical cookies and classifies storage keys with the same catalog", () => {
    expect(readNoticeLoad(observed({ cookies: [TECHNICAL_COOKIE] }), clearPage())).toMatchObject({
      measured: true,
      measurement: { nonExempt: ZERO_COUNT },
    });
    expect(readNoticeLoad(observed({
      webStorage: [{ storageKind: "local_storage", keyName: "_ga", hostname: SITE }],
    }), clearPage())).toMatchObject({
      measured: true,
      measurement: { nonExempt: ONE_ANALYTICS },
    });
  });

  it("keeps the notice state of a page with a banner and the truncation of a truncated snapshot", () => {
    const banner = readNoticeLoad(observed(), bannerWithRejectControl());
    const truncated = readNoticeLoad(observed(), truncatedClearPage("tree"));

    expect(banner.measured && banner.measurement.noticeState).not.toBe("absent_untruncated");
    expect(truncated).toMatchObject({ measured: true, measurement: { truncation: "tree", noticeState: "not_evaluable_truncated" } });
  });

  it("reports the failure code of a failed observation and never invents a measurement", () => {
    expect(readNoticeLoad(observed({ status: "failed", failureCode: "navigation_timeout", pageLoad: null, pendingRequestCount: null }), undefined))
      .toEqual({ measured: false, cause: "navigation_timeout" });
  });

  it("reports snapshot_missing when the observation finished without a snapshot", () => {
    expect(readNoticeLoad(observed(), undefined)).toEqual({ measured: false, cause: "snapshot_missing" });
  });

  it("never puts cookie names, domains or storage keys into the reading", () => {
    const reading = readNoticeLoad(observed({
      cookies: [{ ...ANALYTICS_COOKIE, name: "_ga_ds7731", domain: "tracker-ds7731.example.net" }],
      webStorage: [{ storageKind: "local_storage", keyName: "_fbp_ds7731", hostname: SITE }],
    }), clearPage());

    expect(JSON.stringify(reading)).not.toMatch(/ds7731|tracker-ds7731/u);
  });
});
