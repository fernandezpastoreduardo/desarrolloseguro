import {
} from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import {
  annotateAfterRejectWithRecognition,
  annotateBrowserObservationWithRecognition,
  createPublicAuditTrackerCatalogV2,
  type PublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

/**
 * Dictámenes 43 y 44 sobre la SALIDA FINAL (informe publicado y validado): ningún informe supera el tope que sus
 * entradas activan, y el aviso decide qué pasa con las tecnologías instaladas antes de elegir.
 */

const START = "2026-12-16T10:00:00.000Z";
const END = "2026-12-16T10:00:10.000Z";
const BASELINE_AT = "2026-12-16T10:00:05.000Z";
const AFTER_CLICK_AT = "2026-12-16T10:00:08.000Z";
const SITE = "example.org";
const THIRD_PARTY = "ads.example.net";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  reportId: "123e4567-e89b-42d3-a456-426614174033",
};

// Same synthetic catalog and inputs as the shared fixture (public-audit-browser-aggregate-fixture-v2.spec.ts).
const CATALOG: PublicAuditTrackerCatalogV2 = createPublicAuditTrackerCatalogV2({
  curated: [{
    providerId: "synthetic-ads", provider: "Synthetic Ads", category: "advertising",
    hostnames: [THIRD_PARTY], cookieNames: ["_sad"], firstPartyNames: ["_sad"],
    sourceUrl: "https://example.net/docs", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
  }],
  seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
  catalogVersion: "synthetic-catalog-v1",
});

function baselineBrowser() {
  return annotateBrowserObservationWithRecognition({
    observedAt: BASELINE_AT, pageLoad: "complete",
    cookies: [
      { name: "_sad", domain: THIRD_PARTY, secure: true, httpOnly: false, sameSite: "none", session: false, setBy: "unknown" },
      { name: "session", domain: SITE, secure: true, httpOnly: true, sameSite: "lax", session: true, setBy: "unknown" },
    ],
    webStorage: [
      { storageKind: "local_storage", keyName: "consent-state", hostname: SITE },
      { storageKind: "indexed_db", keyName: "synthetic-id", hostname: THIRD_PARTY },
    ],
    thirdPartyRequests: [
      { hostname: THIRD_PARTY, resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true },
      { hostname: THIRD_PARTY, resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true },
    ],
  }, SITE, CATALOG);
}

type AfterRejectScenario = "none" | "cookie_and_request" | "request_only" | "identifier_request_only" | "request_blocked_only";

function capture(scenario: AfterRejectScenario, baseline = baselineBrowser()): PublicAuditBaselineCaptureInputV2 {
  const base: PublicAuditBaselineCaptureInputV2 = {
    ...IDS, requestedHostname: SITE, observedAt: BASELINE_AT,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 0, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    browser: baseline,
  };
  if (scenario === "none") return base;
  // Post-click reading (delta): a tracker cookie that only appears after rejecting, and/or one third-party request.
  const cookies = scenario === "cookie_and_request"
    ? [{ name: "_sad", domain: THIRD_PARTY, secure: true, httpOnly: false, sameSite: "none" as const, session: false, setBy: "unknown" as const }]
    : [];
  const applied = {
    status: "applied" as const, observedAt: AFTER_CLICK_AT,
    cookies,
    webStorage: [],
    thirdPartyRequests: [scenario === "request_blocked_only"
      // A request the auditor blocked: never effected, so it is an attempt and carries no transmitted identifier.
      ? { hostname: THIRD_PARTY, resourceType: "image", statusCode: null, outcome: "blocked" as const, hasIdentifierParam: true }
      : {
        hostname: THIRD_PARTY, resourceType: "image", statusCode: 200, outcome: "completed" as const,
        hasIdentifierParam: scenario === "identifier_request_only",
      }],
    pageLoad: "complete" as const, pendingRequestCount: 0,
  };
  return {
    ...base,
    browserAfterReject: { ...annotateAfterRejectWithRecognition(applied, SITE, CATALOG), observedAt: AFTER_CLICK_AT },
  };
}

/** Deterministic identities, as in the shared fixture. */
function sequentialId(): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `123e4567-e89b-42d3-a456-${String(next).padStart(12, "0")}`;
  };
}

type Visible = "yes" | "no" | "undetermined";
type Order = "tracking_after_notice" | "tracking_before_notice" | "tracking_without_notice" | "undetermined";
const notice = (visible: Visible, trackingOrder: Order, options: string[] = [], loadsAgree = true) => ({
  version: 1 as const, visible, appearedAfterMs: visible === "yes" ? 200 : null, observedMs: 6000,
  visibleWithoutScrolling: visible === "yes" ? true : null, options, trackingOrder, loadsAgree,
});

const NOTICES = {
  absent: notice("no", "tracking_without_notice"),
  visibleAfter: notice("yes", "tracking_after_notice", ["accept", "reject"]),
  visibleBefore: notice("yes", "tracking_before_notice", ["accept", "reject"]),
  discordant: notice("yes", "undetermined", ["accept", "reject"]),
  paywall: notice("yes", "tracking_after_notice", ["accept", "pay"]),
  undetermined: notice("undetermined", "undetermined", [], false),
  unmeasured: undefined,
};

function publish(
  consentNotice: ReturnType<typeof notice> | undefined, scenario: AfterRejectScenario = "none",
  noticeOrderDiscordantBefore = false,
) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: capture(scenario), reportId: IDS.reportId, startedAt: START, completedAt: END, createId: sequentialId(),
    consentStage: { status: "applicable", motive: "consent_control_located" },
    nonExemptCookiesBeforeChoice: true,
    ...(noticeOrderDiscordantBefore ? { noticeOrderDiscordantBefore: true } : {}),
    ...(consentNotice === undefined ? {} : { consentNotice: consentNotice as never }),
  }).report;
}

type Score = {
  value: number | null; provisional: boolean; appliedCap: { maximum: number; reason: string } | null;
  consentInputs: { noticeVisualEvidencePerLoad: boolean; concordantRejections: number };
  dimensions: { legal: { status: string; score?: number } };
  controls: { controlId: string; status: string; deduction: number; observation?: string }[];
};
const scoreOf = (report: ReturnType<typeof publish>) => report.score as unknown as Score;
const control = (report: ReturnType<typeof publish>, id: string) => scoreOf(report).controls.find((row) => row.controlId === id)!;
const beforeChoice = (report: ReturnType<typeof publish>) =>
  report.findings.filter((finding) => finding.findingCode === "tracking_storage_before_choice");

describe("salida final: topes activados por las entradas, aviso y tecnologías antes de elegir", () => {
  it.each(Object.entries(NOTICES).flatMap(([name, value]) =>
    (["none", "cookie_and_request"] as const).map((scenario) => [name, scenario, value] as const)))(
    "aviso %s, rechazo %s: ningún informe supera el tope que sus entradas activan", (name, scenario, value) => {
      const report = publish(value, scenario);
      const score = scoreOf(report);
      const inputs = score.consentInputs;
      const caps = [100];
      if (name === "absent" && beforeChoice(report).length > 0 && inputs.noticeVisualEvidencePerLoad) caps.push(39);
      if (control(report, "L2").status === "failed" && inputs.concordantRejections >= 2) caps.push(50);
      expect(score.value === null || score.value <= Math.min(...caps)).toBe(true);
    });

  it("A) sin aviso y sin imagen por carga: L1 y L3 fallan, una sola resta de 50, Legal 50 y ningún tope", () => {
    const report = publish(NOTICES.absent);
    expect(control(report, "L1")).toEqual({ controlId: "L1", status: "failed", deduction: 0 });
    expect(control(report, "L3")).toEqual({ controlId: "L3", status: "failed", deduction: 50 });
    expect(scoreOf(report).dimensions.legal).toEqual({ status: "scored", score: 50 });
    expect(scoreOf(report).consentInputs.noticeVisualEvidencePerLoad).toBe(false);
    expect(scoreOf(report).appliedCap).toBeNull();
    expect(beforeChoice(report)).toHaveLength(1);
  });

  it("B) aviso visible antes de las cookies: L1 fallado, resta 50, sin tope, con su literal", () => {
    const report = publish(NOTICES.visibleAfter);
    expect(control(report, "L1")).toEqual({
      controlId: "L1", status: "failed", deduction: 50, observation: "installed_before_choice_notice_visible" });
    expect(control(report, "L3").status).toBe("passed");
    expect(scoreOf(report).appliedCap).toBeNull();
    expect(beforeChoice(report)).toHaveLength(1);
  });

  it("B) tecnologías antes del aviso en las dos cargas: L1 fallado, resta 50, sin tope", () => {
    const report = publish(NOTICES.visibleBefore);
    expect(control(report, "L1")).toEqual({
      controlId: "L1", status: "failed", deduction: 50, observation: "installed_before_notice_appeared" });
    expect(scoreOf(report).appliedCap).toBeNull();
    expect(beforeChoice(report)).toHaveLength(1);
  });

  it("B) orden distinto entre cargas: no concluyente, sin resta, con su hecho", () => {
    const report = publish(NOTICES.discordant, "none", true);
    expect(control(report, "L1")).toEqual({
      controlId: "L1", status: "not_evaluated", deduction: 0, observation: "installed_before_notice_order_discordant" });
    expect(scoreOf(report).appliedCap).toBeNull();
    expect(beforeChoice(report)).toEqual([]);
    expect(report.evidence.some((row) => row.type === "cookie" && row.phase === "before_consent")).toBe(true);
  });

  it.each([["indeterminado", NOTICES.undetermined], ["sin medir", NOTICES.unmeasured]] as const)(
    "C) aviso %s: L1 y L3 sin evaluar, sin resta ni tope", (_name, value) => {
      const report = publish(value);
      expect(control(report, "L1")).toEqual({ controlId: "L1", status: "not_evaluated", deduction: 0 });
      expect(control(report, "L3").status).toBe("not_evaluated");
      expect(scoreOf(report).appliedCap).toBeNull();
      expect(beforeChoice(report)).toEqual([]);
    });

  it("D) no respetar el rechazo resta aparte; con un solo rechazo no topa", () => {
    const report = publish(NOTICES.visibleAfter, "cookie_and_request");
    expect(control(report, "L2")).toMatchObject({ status: "failed", deduction: 50 });
    expect(scoreOf(report).consentInputs.concordantRejections).toBe(1);
    expect(scoreOf(report).dimensions.legal).toEqual({ status: "scored", score: 0 });
    expect(scoreOf(report).appliedCap).toBeNull();
  });

  it("F) pago para rechazar: candidato en L2 sin resta y la global queda provisional", () => {
    const report = publish(NOTICES.paywall);
    expect(control(report, "L2")).toEqual({
      controlId: "L2", status: "not_evaluated", deduction: 0, observation: "consent_conditioned_to_paid_alternative" });
    // Sin Seguridad ni Rendimiento aquí no hay cifra; cuando la hay, es provisional (caso N19 de core).
    expect(scoreOf(report).value === null || scoreOf(report).provisional).toBe(true);
  });
});
