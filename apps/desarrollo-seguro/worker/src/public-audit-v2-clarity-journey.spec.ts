/** Recorrido del control P5 (dictamen 49): del envío bloqueado observado al informe publicado y validado. */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { createClarityEvidenceSealer } from "./public-audit-clarity-evidence-seal.js";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import type { PublicAuditV2BrowserObservation, PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import { createPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import { withNetworkPhases } from "./public-audit-v2-network-runner-fixtures.js";

const CLAIM = {
  jobId: "123e4567-e89b-42d3-a456-426614174001", hostname: "example.org", profileVersion: "public-audit-v1" as const,
  targetUrl: "https://example.org/", leaseToken: "123e4567-e89b-42d3-a456-426614174002",
  analysisId: "123e4567-e89b-42d3-a456-426614174003",
};
const CATALOG = createPublicAuditTrackerCatalogV2({
  curated: [], seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])), catalogVersion: "synthetic-catalog-v1",
});
const check = (controlId: string, evidence: Record<string, unknown>) => ({ controlId, evidence }) as ScanCheck;
const CHECKS: ScanCheck[] = [
  check("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }),
  check("DS-TLS-01", { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true }),
  check("DS-HTTP-01", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
  check("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false }),
];
const ALL = ["page_url", "page_title", "browser_device", "page_content", "user_session_ids"] as const;

const attempt = (categories: readonly (typeof ALL)[number][]): PublicAuditV2BrowserThirdPartyRequest => ({
  hostname: "k.clarity.ms", resourceType: "xhr", statusCode: null, outcome: "blocked", hasIdentifierParam: false,
  documentedEndpoint: "clarity_collect", attemptedCategories: [...categories],
});
const observed = (thirdPartyRequests: PublicAuditV2BrowserThirdPartyRequest[]): PublicAuditV2BrowserObservation => ({
  status: "observed", failureCode: null,
  clarityEvidence: thirdPartyRequests.length === 0 ? undefined : [{
    url: "https://k.clarity.ms/collect", method: "POST", requestedAt: "2026-12-16T10:00:02.000Z", elapsedMs: 1,
    bodySha256: "a".repeat(64), bodyBytes: 1, fieldNames: [], ids: { user: null, session: null }, sample: null,
    clarityVersion: null, noticeFirstVisibleMs: null, noticeRelation: "before_notice_visible", browserVersion: "lab",
    trustedInputEvents: 0,
  }], requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0,
  observedAt: "2026-12-16T10:00:04.000Z", cookies: [], webStorage: [], thirdPartyRequests, discardedEntries: 0, unreadEntries: 0,
  consentStageCapture: {
    snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] }, controlNodes: [],
    noticeProbe: { status: "read", observedMs: 6000, firstVisibleMs: null, withoutScrolling: null, options: [], unclassifiedOverlay: false, cookieFirstSeen: [] },
  },
});

/** La primera observación es la principal; las dos siguientes, las cargas limpias de la etapa de consentimiento. */
async function reportOf(
  main: PublicAuditV2BrowserThirdPartyRequest[], loads: PublicAuditV2BrowserThirdPartyRequest[][], withKey = true,
) {
  const pending = [observed(main), ...loads.map(observed)];
  let tick = Date.parse("2026-12-16T10:00:00.000Z");
  const instance = createPublicAuditV2BrowserProcessor({
    runner: { execute: withNetworkPhases(async () => ({ checks: CHECKS })) } as never,
    observeBeforeChoice: async () => pending.shift() ?? observed(main),
    consentStage: true,
    ...(withKey ? { sealClarityEvidence: createClarityEvidenceSealer(Buffer.alloc(32, 1)) } : {}),
    readCookiePolicy: (async () => ({ status: "not_read", reason: "not_found" })) as never,
    catalog: CATALOG,
    onProgress: () => undefined,
    now: () => new Date((tick += 1_000)),
    createId: randomUUID,
  });
  const result = await instance.execute(CLAIM, new AbortController().signal);
  if (result.outcome === "failed") throw new Error(`failed: ${JSON.stringify(result)}`);
  return result.report as {
    rubricVersion: string;
    clarityBeforeChoice?: unknown;
    score: { methodology: string; dimensions: { privacy: unknown }; controls: { controlId: string; status: string; deduction: number }[] };
  };
}

const p5 = (report: Awaited<ReturnType<typeof reportOf>>) => report.score.controls.find(({ controlId }) => controlId === "P5");

describe("P5 en el informe publicado", () => {
  it("resta 50 en Privacidad con el intento completo en las dos cargas limpias", async () => {
    const report = await reportOf([attempt(ALL)], [[attempt(ALL)], [attempt(ALL.slice(0, 2)), attempt(ALL.slice(2))]]);

    expect(report).toMatchObject({ rubricVersion: "public-audit-rubric-v5", score: { methodology: "Metodología V4" } });
    expect(report.clarityBeforeChoice).toEqual({ version: 1, loads: [
      { requestObserved: true, categories: [...ALL] }, { requestObserved: true, categories: [...ALL] },
    ], evidence: "stored" });
    expect(p5(report)).toEqual({ controlId: "P5", status: "failed", deduction: 50 });
    expect(report.score.dimensions.privacy).toEqual({ status: "scored", score: 50 });
  });

  it("sin clave no resta y el informe lo distingue", async () => {
    const report = await reportOf([attempt(ALL)], [[attempt(ALL)], [attempt(ALL)]], false);

    expect(p5(report)).toEqual({ controlId: "P5", status: "not_evaluated", deduction: 0, observation: "evidence_not_stored" });
  });

  it("no resta si solo una de las dos cargas intentó el envío", async () => {
    const report = await reportOf([attempt(ALL)], [[attempt(ALL)], []]);

    expect(report.clarityBeforeChoice).toEqual({ version: 1, loads: [
      { requestObserved: true, categories: [...ALL] }, { requestObserved: false, categories: null },
    ] });
    expect(p5(report)).toEqual({ controlId: "P5", status: "not_evaluated", deduction: 0 });
  });

  it("un intento con el cuerpo ilegible queda anotado como intento sin datos, no como comunicación", async () => {
    const report = await reportOf([attempt([])], [[{ ...attempt([]), attemptedCategories: undefined }], []]);

    expect(report.clarityBeforeChoice).toMatchObject({ loads: [{ requestObserved: true, categories: [] }, {}] });
  });

  it("sin Clarity, P5 no aplica y el informe no lleva el campo", async () => {
    const report = await reportOf([], [[], []]);

    expect(report).not.toHaveProperty("clarityBeforeChoice");
    expect(p5(report)).toEqual({ controlId: "P5", status: "not_applicable", deduction: 0 });
  });
});
