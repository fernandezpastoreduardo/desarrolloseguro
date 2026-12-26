import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { isPublicAuditV2ProgressCode, isPublicAuditV2ProgressStage } from "@desarrolloseguro/core";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import { PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1 } from "@desarrolloseguro/core";
import { NAVIGATION_CAUSE_CODES } from "./public-audit-v2-browser-navigation-cause.js";
import {
  PublicAuditV2BrowserContractError,
  PublicAuditV2BrowserRunFailedError,
} from "./public-audit-v2-browser-run-contract.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2BrowserObserveOptions } from "./public-audit-v2-browser-coordinator-client.js";
import { PublicAuditV2ProgressSequenceError } from "./public-audit-v2-progress-sequence.js";
import { createPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import { parseProcessorResult, type PublicAuditProcessorClaimV2 } from "./public-audit-worker-loop-v2.js";
import { createVisualEvidenceSealer } from "./public-audit-visual-evidence-seal.js";
import { networkRunner, withNetworkPhases } from "./public-audit-v2-network-runner-fixtures.js";

const CLAIM: PublicAuditProcessorClaimV2 = {
  jobId: "123e4567-e89b-42d3-a456-426614174001", hostname: "example.org", profileVersion: "public-audit-v1",
  targetUrl: "https://example.org/", leaseToken: "123e4567-e89b-42d3-a456-426614174002",
  analysisId: "123e4567-e89b-42d3-a456-426614174003",
};

const CATALOG = createPublicAuditTrackerCatalogV2({
  curated: [{
    providerId: "synthetic-analytics", provider: "Synthetic Analytics", category: "analytics",
    hostnames: ["stats.example.net"], cookieNames: ["_sa"], firstPartyNames: [],
    sourceUrl: "https://example.net/docs", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
  }],
  seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
  catalogVersion: "synthetic-catalog-v1",
});

const check = (controlId: string, evidence: Record<string, unknown>, method?: string) =>
  ({ controlId, evidence, ...(method ? { method } : {}) }) as ScanCheck;
/** Network checks with every header present except CSP, so the technical finding does not hide the legal one. */
const GOOD: ScanCheck[] = [
  check("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }),
  check("DS-TLS-01", { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true }),
  check("DS-HTTP-01", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
  check("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false }),
];

const OBSERVED_AT = "2026-12-16T10:00:04.000Z";
const analyticsCookie = { name: "_sa", domain: "stats.example.net", secure: true, httpOnly: false, sameSite: "none" as const, session: false, setBy: "unknown" as const };
const observed = (changes: Partial<PublicAuditV2BrowserObservation> = {}): PublicAuditV2BrowserObservation => ({
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0, observedAt: OBSERVED_AT,
  cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0, ...changes,
});
const failedObservation: PublicAuditV2BrowserObservation = {
  ...observed({ status: "failed", failureCode: "navigation_timeout", pageLoad: null, pendingRequestCount: null }),
  cookies: [], webStorage: [], thirdPartyRequests: [],
};

function clock() {
  let tick = Date.parse("2026-12-16T10:00:00.000Z");
  return () => new Date((tick += 1_000));
}

function processor(options: {
  checks?: ScanCheck[];
  runnerFails?: boolean;
  afterReject?: boolean;
  consentLocatorV2Enabled?: boolean;
  legitimateInterestOptions?: boolean;
  consentStage?: boolean;
  transparency?: boolean;
  readCookiePolicy?: (input: unknown) => Promise<unknown>;
  measurePerformance?: () => Promise<never>;
  sealVisualEvidence?: Parameters<typeof createPublicAuditV2BrowserProcessor>[0]["sealVisualEvidence"];
  onActivity?: () => void;
  observe?: (targetUrl: string, signal: AbortSignal, options: { afterReject: boolean; consentStage?: boolean }) => Promise<PublicAuditV2BrowserObservation>;
}) {
  const onProgress = vi.fn();
  const observe = vi.fn(options.observe ?? (async () => observed()));
  const execute = vi.fn(withNetworkPhases(async () => {
    if (options.runnerFails) throw new Error("secret internal detail");
    return { checks: options.checks ?? GOOD };
  }));
  const instance = createPublicAuditV2BrowserProcessor({
    runner: { execute } as never,
    observeBeforeChoice: observe,
    afterReject: options.afterReject,
    ...(options.consentLocatorV2Enabled === undefined ? {} : { consentLocatorV2Enabled: options.consentLocatorV2Enabled }),
    legitimateInterestOptions: options.legitimateInterestOptions,
    consentStage: options.consentStage,
    transparency: options.transparency,
    ...(options.readCookiePolicy === undefined ? {} : { readCookiePolicy: options.readCookiePolicy as never }),
    ...(options.measurePerformance === undefined ? {} : { measurePerformance: options.measurePerformance }),
    ...(options.sealVisualEvidence === undefined ? {} : { sealVisualEvidence: options.sealVisualEvidence }),
    ...(options.onActivity === undefined ? {} : { onActivity: options.onActivity }),
    catalog: CATALOG,
    onProgress,
    now: clock(),
    createId: randomUUID,
  });
  return { instance, onProgress, observe, execute };
}

const signal = () => new AbortController().signal;

/** Dos cargas de consentimiento sin aviso: las tecnologías previas son un hallazgo (dictamen 45). */
const NO_NOTICE_CAPTURE = {
  snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] },
  controlNodes: [],
  noticeProbe: { status: "read" as const, observedMs: 6000, firstVisibleMs: null, withoutScrolling: null, options: [], unclassifiedOverlay: false, cookieFirstSeen: [] },
};
/** Dos cargas con aviso visible a los 800 ms y la cookie de analítica vista después (dictamen 44: tecnologías tras el aviso). */
const NOTICE_THEN_COOKIE_CAPTURE = {
  ...NO_NOTICE_CAPTURE,
  noticeProbe: {
    status: "read" as const, observedMs: 6000, firstVisibleMs: 800, withoutScrolling: true, options: ["accept" as const, "reject" as const],
    unclassifiedOverlay: false, cookieFirstSeen: [{ name: "_sa", domain: "stats.example.net", atMs: 1500 }],
  },
};
const NO_NOTICE_CONSENT = {
  consentStage: true as const,
  readCookiePolicy: async () => ({ status: "not_read", reason: "not_found" }),
};
const ACTIVE_F0 = { status: "measured" as const, options: [{ semantics: "direct" as const, state: "active" as const }] };

describe("evidencia visual de la ausencia de aviso", () => {
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9]).toString("base64");
  const visualEvidence = (equivalentLayer: boolean) => ({
    url: "https://example.org/", capturedAt: OBSERVED_AT, equivalentLayer,
    images: [{ region: "bottom" as const, jpegBase64: JPEG }, { region: "center" as const, jpegBase64: JPEG }],
  });
  const run = async (options: { seal: boolean; equivalentLayer?: boolean; images?: boolean }) => {
    const { instance, observe } = processor({
      ...NO_NOTICE_CONSENT,
      ...(options.seal ? { sealVisualEvidence: createVisualEvidenceSealer(Buffer.alloc(32, 7)) } : {}),
      observe: async () => observed({ cookies: [analyticsCookie], consentStageCapture: options.images === false
        ? NO_NOTICE_CAPTURE
        : { ...NO_NOTICE_CAPTURE, visualEvidence: visualEvidence(options.equivalentLayer === true) } }),
    });
    const result = await instance.execute(CLAIM, signal());
    if (result.outcome === "failed") throw new Error("analysis_failed");
    return { result, observe };
  };
  const capOf = ({ result }: Awaited<ReturnType<typeof run>>) =>
    (result.report as { score: { appliedCap: { maximum: number } | null } }).score.appliedCap?.maximum ?? null;

  it("con clave e imagen de cada carga: tope 39, hashes en el informe y cuatro imágenes cifradas", async () => {
    const outcome = await run({ seal: true });
    expect(capOf(outcome)).toBe(39);
    expect(outcome.result.visualEvidence).toHaveLength(4);
    const published = (outcome.result.report as { visualEvidence: { images: Array<{ sha256: string }> } }).visualEvidence;
    expect(published.images.map(({ sha256 }) => sha256)).toEqual(outcome.result.visualEvidence!.map(({ sha256 }) => sha256));
    expect(JSON.stringify(outcome.result.report)).not.toContain(JPEG);
    expect(outcome.observe).toHaveBeenCalledWith(CLAIM.targetUrl, expect.any(AbortSignal),
      expect.objectContaining({ consentStage: true, visualEvidence: true }));
    expect(parseProcessorResult(outcome.result, { ...CLAIM, jobId: CLAIM.analysisId } as never)).not.toBeNull();
    expect(parseProcessorResult({ ...outcome.result, visualEvidence: undefined }, { ...CLAIM, jobId: CLAIM.analysisId } as never)).toBeNull();
  });

  it.each([
    ["sin verificar la salida en la carga 1", [true, false], { egressUnverified: true as const }],
    ["sin verificar la salida en la carga 2", [false, true], { egressUnverified: true as const }],
    ["sin verificar la salida en ambas", [true, true], { egressUnverified: true as const }],
    ["con una carga incompleta", [true, false], {}],
  ])("%s, aunque haya imágenes: ni tope, ni «sin aviso», ni imagen guardada", async (_name, affected, extra) => {
    let loads = 0;
    const { instance } = processor({
      ...NO_NOTICE_CONSENT,
      sealVisualEvidence: createVisualEvidenceSealer(Buffer.alloc(32, 7)),
      observe: async (_target, _signal, options) => {
        const changes = options.consentStage === true && affected[loads++] ? { pageLoad: "incomplete" as const, ...extra } : {};
        return observed({ cookies: [analyticsCookie], ...changes,
          consentStageCapture: { ...NO_NOTICE_CAPTURE, visualEvidence: visualEvidence(false) } });
      },
    });

    const result = await instance.execute(CLAIM, signal());

    if (result.outcome === "failed") throw new Error("analysis_failed");
    expect(loads).toBeGreaterThanOrEqual(2);
    expect((result.report as { score: { appliedCap: { maximum: number } | null } }).score.appliedCap).toBeNull();
    expect((result.report as { consentNotice?: { visible: string } }).consentNotice?.visible).toBe("undetermined");
    expect(result).not.toHaveProperty("visualEvidence");
    expect(result.report).not.toHaveProperty("visualEvidence");
  });

  it.each([
    ["sin clave", { seal: false }],
    ["sin imágenes", { seal: true, images: false }],
    ["con una capa equivalente", { seal: true, equivalentLayer: true }],
  ])("%s: ningún tope, ninguna imagen y el análisis sigue", async (_name, options) => {
    const outcome = await run(options);
    expect(capOf(outcome)).toBeNull();
    expect(outcome.result).not.toHaveProperty("visualEvidence");
    expect(outcome.result.report).not.toHaveProperty("visualEvidence");
    if (!options.seal) {
      expect(outcome.observe).not.toHaveBeenCalledWith(CLAIM.targetUrl, expect.any(AbortSignal),
        expect.objectContaining({ visualEvidence: true }));
    }
  });
});

describe("createPublicAuditV2BrowserProcessor", () => {
  it("publishes the accredited legal violation of a curated analytics cookie seen before any choice", async () => {
    const { instance, observe, onProgress } = processor({
      ...NO_NOTICE_CONSENT,
      observe: async () => observed({ cookies: [analyticsCookie], consentStageCapture: NO_NOTICE_CAPTURE }),
    });

    const result = await instance.execute(CLAIM, signal());

    expect(observe).toHaveBeenCalledWith(CLAIM.targetUrl, expect.any(AbortSignal), expect.objectContaining({ afterReject: false }));
    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId });
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const report = result.report as {
      status: string; summaryCode: string; score: { state: string };
      findings: Array<Record<string, unknown>>; legalConsequences: unknown[]; sources: Array<{ sourceRef: string }>;
    };
    expect(report).toMatchObject({ status: "incomplete", summaryCode: "confirmed_legal_violation", score: { state: "not_evaluable" } });
    expect(report.findings.filter(({ classification }) => classification === "legal")).toEqual([expect.objectContaining({
      findingCode: "tracking_storage_before_choice", status: "accredited", severity: "grave", sourceRefs: ["es-lssi"],
    })]);
    expect(report.legalConsequences).toHaveLength(1);
    expect(report.sources.map(({ sourceRef }) => sourceRef)).toEqual(["es-lssi"]);
    expect(onProgress.mock.calls.map(([event]) => event)).toEqual([
      { stage: "target_resolution", code: "started" },
      { stage: "target_resolution", code: "completed" },
      { stage: "navigation", code: "started" },
      { stage: "navigation", code: "completed" },
      { stage: "deterministic_checks", code: "started" },
      { stage: "deterministic_checks", code: "completed" },
      { stage: "capture", code: "started" },
      { stage: "capture", code: "completed" },
      { stage: "consent", code: "started" },
      { stage: "consent", code: "completed" },
      { stage: "luna_analysis", code: "unavailable" },
      { stage: "assembly", code: "started" },
      { stage: "assembly", code: "completed" },
    ]);
  });

  it("adds the closed navigation cause to the internal diagnosis without changing the published capture cause", async () => {
    const withCause: PublicAuditV2BrowserObservation = {
      ...failedObservation, failureCode: "navigation_failed", navigationCauseCode: "navigation_proxy_failed",
    };
    const { instance } = processor({ observe: async () => withCause });

    const result = await instance.execute(CLAIM, signal());

    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(result).toMatchObject({ browserDiagnostic: { codes: ["navigation_failed", "navigation_proxy_failed"] } });
    const report = result.report as { timeline: Array<{ stage: string; causeCode?: string }> };
    expect(report.timeline.find(({ stage }) => stage === "capture")).toMatchObject({ causeCode: "capture_protocol_failed" });
    expect(JSON.stringify(report)).not.toContain("navigation_proxy_failed");
  });

  it("keeps the network report and the closed capture cause when the browser observation failed, inventing nothing", async () => {
    const { instance, onProgress } = processor({ observe: async () => failedObservation });

    const result = await instance.execute(CLAIM, signal());

    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const report = result.report as {
      status: string; summaryCode: string; findings: Array<{ classification: string; findingCode: string }>;
      timeline: Array<{ stage: string; causeCode?: string }>; score: { state: string };
    };
    expect(report.status).toBe("incomplete");
    expect(report.score.state).toBe("not_evaluable");
    expect(report.findings.map(({ classification }) => classification)).not.toContain("legal");
    expect(report.findings.map(({ findingCode }) => findingCode)).toContain("security_header_csp_absent");
    expect(report.summaryCode).toBe("accredited_findings");
    expect(report.timeline.find(({ stage }) => stage === "capture")).toMatchObject({ state: "incomplete", causeCode: "capture_timeout" });
    expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "failed" });
    expect(result).toMatchObject({ browserDiagnostic: { codes: ["navigation_timeout"] } });
    expect(publishedArtifacts(result)).not.toContain("navigation_timeout");
  });

  it.each([
    ["browser_launch_failed", "capture_protocol_failed"],
    ["navigation_failed", "capture_protocol_failed"],
    ["navigation_no_response", "capture_timeout"],
    ["navigation_timeout", "capture_timeout"],
    ["request_budget_exceeded", "capture_budget_exceeded"],
    ["observation_aborted", "capture_observation_incomplete"],
    ["observation_read_failed", "capture_observation_incomplete"],
    ["invalid_target", "capture_protocol_failed"],
    ["invalid_proxy", "capture_protocol_failed"],
  ] as const)("maps the browser failure %s to the closed capture cause %s", async (failureCode, causeCode) => {
    const { instance } = processor({ observe: async () => ({ ...failedObservation, failureCode }) });
    const result = await instance.execute(CLAIM, signal());
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const timeline = (result.report as { timeline: Array<{ stage: string; causeCode?: string }> }).timeline;
    expect(timeline.find(({ stage }) => stage === "capture")).toMatchObject({ causeCode });
    expect(result).toMatchObject({ browserDiagnostic: { codes: [failureCode] } });
    expect(publishedArtifacts(result)).not.toContain(failureCode);
  });

  it("publishes no legal finding for an unrecognized cookie observed before any choice", async () => {
    const { instance } = processor({
      observe: async () => observed({
        cookies: [{ name: "lang", domain: "example.org", secure: true, httpOnly: false, sameSite: "lax", session: true, setBy: "unknown" }],
      }),
    });
    const result = await instance.execute(CLAIM, signal());
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const report = result.report as { summaryCode: string; findings: Array<{ classification: string }> };
    expect(report.findings.map(({ classification }) => classification)).not.toContain("legal");
    expect(report.summaryCode).toBe("accredited_findings");
  });

  it("records third-party requests as measured facts without any legal finding when no cookie is involved", async () => {
    const { instance } = processor({
      observe: async () => observed({
        thirdPartyRequests: [{ hostname: "stats.example.net", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true }],
      }),
    });
    const result = await instance.execute(CLAIM, signal());
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const report = result.report as {
      evidence: Array<{ type: string }>; findings: Array<{ classification: string }>;
    };
    expect(report.evidence.map(({ type }) => type)).toContain("third_party_request");
    expect(report.findings.map(({ classification }) => classification)).not.toContain("legal");
  });

  it("treats a runner that throws as an observation that did not complete, without leaking its detail", async () => {
    const { instance } = processor({ observe: async () => { throw new Error("chromium stack trace"); } });
    const result = await instance.execute(CLAIM, signal());
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(JSON.stringify(result)).not.toContain("chromium stack trace");
    expect(result).toMatchObject({ browserDiagnostic: { codes: ["observation_unexpected_error"] } });
    const timeline = (result.report as { timeline: Array<{ stage: string; causeCode?: string }> }).timeline;
    expect(timeline.find(({ stage }) => stage === "capture")).toMatchObject({ causeCode: "capture_observation_incomplete" });
  });

  it("does not attach browser facts without a network checkpoint and says so with the capture cause", async () => {
    const unavailable = [
      check("DS-DNS-01", { probeErrorCode: "dns_resolution_failed" }),
      check("DS-TLS-01", { probeErrorCode: "request_timeout" }),
      check("DS-HTTP-01", { probeErrorCode: "request_timeout" }),
      check("DS-HDR-01", { probeErrorCode: "request_timeout" }),
    ];
    const { instance, onProgress } = processor({
      checks: unavailable,
      observe: async () => observed({ cookies: [analyticsCookie] }),
    });
    const result = await instance.execute(CLAIM, signal());
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const report = result.report as { summaryCode: string; findings: Array<{ classification: string }>; timeline: Array<{ stage: string; causeCode?: string }> };
    expect(report.findings.map(({ classification }) => classification)).not.toContain("legal");
    expect(report.timeline.find(({ stage }) => stage === "capture")).toMatchObject({ causeCode: "capture_observation_incomplete" });
    expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "partial" });
    expect(result).toMatchObject({ browserDiagnostic: { codes: ["network_baseline_missing"] } });
  });

  it("fails the job with the closed capture code and never observes the browser when the network run fails", async () => {
    const { instance, observe } = processor({ runnerFails: true });
    const result = await instance.execute(CLAIM, signal());
    expect(result).toEqual({ outcome: "failed", analysisId: CLAIM.analysisId, failureCode: "capture_failed", stage: "capture", failureCause: "network_run_failed" });
    expect(observe).not.toHaveBeenCalled();
  });
});

describe("createPublicAuditV2BrowserProcessor internal diagnosis (W6)", () => {
  it.each([
    ["coordinator_unavailable", ["coordinator_unreachable"]],
    ["coordinator_socket_untrusted", ["coordinator_socket_untrusted"]],
    ["request_aborted", ["coordinator_request_aborted"]],
    ["coordinator_response_too_large", ["coordinator_response_too_large"]],
  ] as const)("keeps the transport failure %s as the closed diagnosis %j", async (message, codes) => {
    const { instance } = processor({ observe: async () => { throw new Error(message); } });
    const result = await instance.execute(CLAIM, signal());
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(result).toMatchObject({ browserDiagnostic: { codes } });
    expect(publishedArtifacts(result)).not.toContain(message);
    expect(publishedArtifacts(result)).not.toContain(codes[0]);
    expect(result.report).toMatchObject({ timeline: expect.arrayContaining([expect.objectContaining({
      stage: "capture", causeCode: "capture_observation_incomplete",
    })]) });
  });

  it("keeps the closed run failure codes of the coordinator, all of them, in the diagnosis", async () => {
    const codes = ["proxy_stats_unavailable", "browser_run_failed"] as const;
    const { instance } = processor({ observe: async () => { throw new PublicAuditV2BrowserRunFailedError([...codes]); } });
    const result = await instance.execute(CLAIM, signal());
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(result).toMatchObject({ browserDiagnostic: { codes: [...codes] } });
    expect(publishedArtifacts(result)).not.toContain("proxy_stats_unavailable");
  });

  describe("observation without proxy statistics", () => {
    // El proxy no confirmó que no cortara la carga (presupuesto): los hechos vistos valen; las ausencias, no.
    const unverified = (changes: Partial<PublicAuditV2BrowserObservation> = {}) =>
      observed({ pageLoad: "incomplete", egressUnverified: true, ...changes });
    const claim = { ...CLAIM, analysisId: CLAIM.jobId };

    it("keeps the report and its accredited facts, says what was not verified and passes the worker parser", async () => {
      const { instance } = processor({ ...NO_NOTICE_CONSENT, observe: async () => unverified({ cookies: [analyticsCookie], consentStageCapture: NOTICE_THEN_COOKIE_CAPTURE }) });

      const result = await instance.execute(claim, signal());

      if (result.outcome !== "incomplete") throw new Error("expected incomplete");
      expect(result).toMatchObject({ browserDiagnostic: { codes: ["proxy_stats_unavailable"] } });
      const report = result.report as { findings: Array<Record<string, unknown>>; timeline: unknown[]; score: { state: string } };
      expect(report.findings).toContainEqual(expect.objectContaining({ findingCode: "tracking_storage_before_choice" }));
      expect(report.timeline).toContainEqual(expect.objectContaining({ stage: "capture", causeCode: "capture_observation_incomplete" }));
      expect(report.score.state).toBe("not_evaluable");
      expect(JSON.stringify(result.captureFacts)).toContain('"browserLoadComplete":false');
      expect(publishedArtifacts(result)).not.toContain("proxy_stats_unavailable");
      expect(parseProcessorResult(result, claim)).not.toBeNull();
    });

    it("with no notice seen, it does not say there was none and accredits nothing before the choice", async () => {
      const { instance } = processor({ ...NO_NOTICE_CONSENT, observe: async () => unverified({ cookies: [analyticsCookie], consentStageCapture: NO_NOTICE_CAPTURE }) });

      const result = await instance.execute(claim, signal());

      if (result.outcome !== "incomplete") throw new Error("expected incomplete");
      const report = result.report as { findings: Array<Record<string, unknown>>; consentNotice?: { visible: string } };
      expect(report.consentNotice?.visible).toBe("undetermined");
      expect(report.findings).not.toContainEqual(expect.objectContaining({ findingCode: "tracking_storage_before_choice" }));
      expect(parseProcessorResult(result, claim)).not.toBeNull();
    });

    it("never concludes that there is no reject control", async () => {
      const { instance } = processor({
        afterReject: true, observe: async () => unverified({ afterReject: { status: "control_not_found" } }),
      });

      const result = await instance.execute(claim, signal());

      if (result.outcome !== "incomplete") throw new Error("expected incomplete");
      expect(result.browserDiagnostic?.codes).toEqual(expect.arrayContaining(["after_reject_control_not_found", "proxy_stats_unavailable"]));
      expect(result.report).toMatchObject({ timeline: expect.arrayContaining([expect.objectContaining({
        stage: "capture", causeCode: "capture_observation_incomplete",
      })]) });
      expect(parseProcessorResult(result, claim)).not.toBeNull();
    });

    it("does not publish the reading of the legitimate interest options", async () => {
      const { instance } = processor({
        legitimateInterestOptions: true, observe: async () => unverified({ legitimateInterestOptions: ACTIVE_F0 }),
      });

      const result = await instance.execute(claim, signal());

      if (result.outcome !== "incomplete") throw new Error("expected incomplete");
      expect(result.report).not.toHaveProperty("legitimateInterestOptions");
    });

    it("leaves the consent stage undecided", async () => {
      const capture = {
        snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] },
        controlNodes: [],
      };
      const readCookiePolicy = vi.fn(async () => { throw new Error("not_needed"); });
      const { instance } = processor({ consentStage: true, readCookiePolicy, observe: async () => unverified({
        consentStageCapture: capture,
      }) });

      const result = await instance.execute(claim, signal());

      if (result.outcome !== "incomplete") throw new Error("expected incomplete");
      expect(result.consentDiagnosis?.decision).toMatchObject({ status: "indeterminate", motive: "page_load_incomplete" });
      expect(parseProcessorResult(result, claim)).not.toBeNull();
    });
  });

  it("keeps the contract violation of the coordinator response and its issues, without the response content", async () => {
    const { instance } = processor({
      observe: async () => { throw new PublicAuditV2BrowserContractError("output", ["output_request_id_mismatch", "cookies_entry_invalid"]); },
    });
    const result = await instance.execute(CLAIM, signal());
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(result).toMatchObject({
      browserDiagnostic: { codes: ["coordinator_response_invalid", "output_request_id_mismatch", "cookies_entry_invalid"] },
    });
    expect(publishedArtifacts(result)).not.toContain("output_request_id_mismatch");
  });

  it("classifies an input-side contract violation as contract_violation", async () => {
    const { instance } = processor({
      observe: async () => { throw new PublicAuditV2BrowserContractError("input", ["target_url_invalid"]); },
    });
    const result = await instance.execute(CLAIM, signal());
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(result).toMatchObject({ browserDiagnostic: { codes: ["contract_violation", "target_url_invalid"] } });
  });

  it("classifies a resolved value that is not an observation as observation_unexpected_error", async () => {
    const { instance } = processor({ observe: async () => null as unknown as PublicAuditV2BrowserObservation });
    const result = await instance.execute(CLAIM, signal());
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(result).toMatchObject({ browserDiagnostic: { codes: ["observation_unexpected_error"] } });
    expect(result.report).toMatchObject({ status: "incomplete" });
  });

  it("attaches no diagnosis when the browser observation completed and the baseline has its checkpoint", async () => {
    const { instance } = processor({ observe: async () => observed() });
    const result = await instance.execute(CLAIM, signal());
    expect(result).not.toHaveProperty("browserDiagnostic");
  });
});

/** Text of every field that can reach the published report or the store. */
function publishedArtifacts(result: unknown): string {
  const { run, captureFacts, report } = result as Record<string, unknown>;
  return JSON.stringify({ run, captureFacts, report });
}

describe("createPublicAuditV2BrowserProcessor edge cases", () => {
  it("keeps the network report when the browser observation returns a legitimate cookie set", async () => {
    const { instance } = processor({
      observe: async () => observed({
        cookies: [
          { ...analyticsCookie, name: "_sa", domain: "stats.example.net" },
          { ...analyticsCookie, name: "session_id", domain: "example.org", secure: true, sameSite: "lax" as const },
        ],
      }),
    });
    const result = await instance.execute(CLAIM, signal());
    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId });
  });

  it("publishes an incomplete page load with the same facts and no diagnosis, without changing the public cause", async () => {
    const { instance, onProgress } = processor({
      observe: async () => observed({ pageLoad: "incomplete", pendingRequestCount: 2 }),
    });
    const result = await instance.execute(CLAIM, signal());
    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId });
    expect(result).not.toHaveProperty("browserDiagnostic");
    expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "completed" });
  });

  it("publishes the load cause when the wait ran out, without changing score, status or stages (dictamen 16, C4)", async () => {
    const run = async (changes: Partial<PublicAuditV2BrowserObservation>) => {
      const { instance } = processor({ observe: async () => observed({ pageLoad: "incomplete", pendingRequestCount: 2, ...changes }) });
      const result = await instance.execute(CLAIM, signal());
      if (result.outcome === "failed") throw new Error("analysis_failed");
      return result.report as Record<string, unknown>;
    };
    const plain = await run({});
    const timedOut = await run({ loadTimedOut: true });
    expect(plain).not.toHaveProperty("pageLoadCauseCode");
    expect(timedOut.pageLoadCauseCode).toBe("page_load_incomplete");
    // Los identificadores de hallazgo son aleatorios en cada ejecución.
    const withoutIds = (value: unknown) => JSON.stringify(value)
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gu, "id");
    for (const key of ["score", "rubric", "status", "findings", "summaryCode"]) expect(withoutIds(timedOut[key])).toBe(withoutIds(plain[key]));
    const stagesOf = (report: Record<string, unknown>) => (report.timeline as Array<{ stage: string; state: string; causeCode?: string }>)
      .map(({ stage, state, causeCode }) => [stage, state, causeCode]);
    expect(stagesOf(timedOut)).toEqual(stagesOf(plain));
    // Sin las estadísticas del proxy no consta que la espera se agotara por tiempo: se conserva solo la causa que ya había.
    expect(await run({ loadTimedOut: true, egressUnverified: true })).not.toHaveProperty("pageLoadCauseCode");
  });

  it("publishes the network report when the observer has already kept one cookie per name and domain", async () => {
    const { instance } = processor({
      observe: async () => observed({
        cookies: [{ ...analyticsCookie, name: "sid", domain: "example.org" }],
        discardedEntries: 1,
      }),
    });
    const result = await instance.execute(CLAIM, signal());
    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId });
  });

  it("fails closed with report_validation_failed when an observation repeats a cookie identity, without a partial report", async () => {
    // La unicidad es responsabilidad del observador; el procesador no la corrige en silencio.
    const { instance } = processor({
      observe: async () => observed({
        cookies: [
          { ...analyticsCookie, name: "sid", domain: "example.org" },
          { ...analyticsCookie, name: "sid", domain: "example.org", session: true },
        ],
      }),
    });
    const result = await instance.execute(CLAIM, signal());
    expect(result).toEqual({
      outcome: "failed", analysisId: CLAIM.analysisId, failureCode: "report_validation_failed", stage: "assembly", failureCause: "assembly_failed",
      // El validador de la captura rechaza; el campo no se declara en esta ruta, así que queda explícito como `undetermined`.
      assemblyRejection: { validator: "public_audit_capture_bundle_v2_invalid", field: "undetermined" },
    });
  });

  it("records the safe exception name and message of an assembly failure without cookie or host data", async () => {
    const written: string[] = [];
    const spy = vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    });
    try {
      const { instance } = processor({
        observe: async () => observed({
          cookies: [
            { ...analyticsCookie, name: "sid", domain: "example.org" },
            { ...analyticsCookie, name: "sid", domain: "example.org", session: true },
          ],
        }),
      });
      await instance.execute(CLAIM, signal());
    } finally {
      spy.mockRestore();
    }
    const lines = written.join("").split("\n").filter((line) => line.includes("public_audit_stage_error"));
    expect(lines).toHaveLength(1);
    const event = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(event).toMatchObject({ type: "public_audit_stage_error", stage: "assembly", errorName: expect.any(String), errorMessage: expect.any(String) });
    expect(lines[0]).not.toContain("sid");
    expect(lines[0]).not.toContain("example.org");
  });

  it("paso 2b-ii: a non-applied afterReject publishes nothing in the rejected phase", async () => {
    const { instance } = processor({
      afterReject: true,
      observe: async () => observed({ afterReject: { status: "control_not_found" } }),
    });

    const result = await instance.execute(CLAIM, signal());

    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId });
    const report = (result as unknown as { report: { consentStates: Record<string, string> } }).report;
    expect(report.consentStates.rejected).toBe("unavailable");
    expect(JSON.stringify(result)).not.toContain(analyticsCookie.name);
  });

  it("paso 2b-ii: with the flag on it asks for afterReject and publishes the applied reading as the rejected phase", async () => {
    const afterReject = {
      status: "applied" as const, observedAt: OBSERVED_AT, cookies: [analyticsCookie], webStorage: [],
      thirdPartyRequests: [], pageLoad: "complete" as const, pendingRequestCount: 0,
    };
    const { instance, observe } = processor({
      afterReject: true,
      observe: async () => observed({ afterReject }),
    });

    const result = await instance.execute(CLAIM, signal());

    expect(observe).toHaveBeenCalledWith(CLAIM.targetUrl, expect.any(AbortSignal), expect.objectContaining({ afterReject: true }));
    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId });
    const report = (result as unknown as { report: { consentStates: Record<string, string> } }).report;
    expect(report.consentStates.rejected).toBe("observed");
    expect(JSON.stringify(result)).not.toContain("afterReject");
  });

  describe("almacenamiento antes de elegir y tras el rechazo (LOTE4B)", () => {
    // Cada caso lleva su medición del aviso explícita: con control de rechazo localizado, el aviso se midió visible en las dos cargas.
    const run = async (afterReject: PublicAuditV2BrowserObservation["afterReject"], capture: typeof NO_NOTICE_CAPTURE | typeof NOTICE_THEN_COOKIE_CAPTURE = NOTICE_THEN_COOKIE_CAPTURE) => {
      const { instance } = processor({ ...NO_NOTICE_CONSENT, afterReject: true,
        observe: async () => observed({ cookies: [analyticsCookie], afterReject, consentStageCapture: capture }) });
      const result = await instance.execute(CLAIM, signal()) as unknown as {
        report: { findings: Array<{ findingCode: string; classification: string; severity: string }> };
      };
      return result.report.findings.filter(({ classification }) => classification === "legal")
        .map(({ findingCode, severity }) => [findingCode, severity]);
    };

    it("rechazo aplicado y la cookie persiste: dos hallazgos graves, cada uno con su resta", async () => {
      expect(await run({
        status: "applied", observedAt: OBSERVED_AT, cookies: [analyticsCookie], webStorage: [],
        thirdPartyRequests: [], pageLoad: "complete", pendingRequestCount: 0,
      })).toEqual([
        ["tracking_storage_before_choice", "grave"],
        ["tracking_storage_persists_after_reject", "grave"],
      ]);
    });

    it.each(["control_ambiguous", "click_not_applied"] as const)(
      "%s: con aviso visible medido en las dos cargas, solo queda la de antes de elegir",
      async (status) => {
        expect(await run({ status })).toEqual([["tracking_storage_before_choice", "grave"]]);
      },
    );

    it.each(["control_not_found", "click_uncertain"] as const)(
      "%s: sin aviso medido y sin control localizado, solo queda la de antes de elegir",
      async (status) => {
        expect(await run({ status }, NO_NOTICE_CAPTURE)).toEqual([["tracking_storage_before_choice", "grave"]]);
      },
    );

    it("con el aviso sin medir (sin sonda), lo previo no se acredita", async () => {
      const { instance } = processor({ ...NO_NOTICE_CONSENT, afterReject: true,
        observe: async () => observed({ cookies: [analyticsCookie], afterReject: { status: "control_ambiguous" }, consentStageCapture: { ...NO_NOTICE_CAPTURE, noticeProbe: { ...NO_NOTICE_CAPTURE.noticeProbe, status: "failed" as const } } }) });
      const result = await instance.execute(CLAIM, signal()) as unknown as { report: { findings: Array<{ findingCode: string; classification: string }> } };
      expect(result.report.findings.filter(({ classification }) => classification === "legal")).toEqual([]);
    });
  });

  describe("opciones de interés legítimo (pieza A)", () => {
    const INACTIVE_F0 = { status: "measured" as const, options: [{ semantics: "direct" as const, state: "inactive" as const }] };
    const reportOf = (result: unknown) => (result as { report: Record<string, unknown> }).report;

    it("sin la bandera, la entrada no cambia y el informe no trae el hecho LI", async () => {
      const { instance, observe } = processor({ observe: async () => observed({ legitimateInterestOptions: ACTIVE_F0 }) });
      const result = await instance.execute(CLAIM, signal());
      expect(observe).toHaveBeenCalledWith(CLAIM.targetUrl, expect.any(AbortSignal), expect.objectContaining({ afterReject: false }));
      expect(reportOf(result)).not.toHaveProperty("legitimateInterestOptions");
    });

    it("con la bandera, publica solo el texto aprobado del hecho inicial F0 activo", async () => {
      const { instance, observe } = processor({
        legitimateInterestOptions: true,
        observe: async () => observed({ legitimateInterestOptions: ACTIVE_F0 }),
      });
      const result = await instance.execute(CLAIM, signal());
      expect(observe).toHaveBeenCalledWith(CLAIM.targetUrl, expect.any(AbortSignal), expect.objectContaining({ afterReject: false, legitimateInterestOptions: true }));
      expect(reportOf(result).legitimateInterestOptions).toEqual({
        phase: "F0",
        blockTitle: "Opciones de interés legítimo activas tras rechazar el consentimiento",
        text: "En el estado inicial del mecanismo de consentimiento se han observado una o más opciones de interés legítimo activadas por defecto. Este estado no acredita por sí solo la ejecución efectiva de los tratamientos asociados.",
      });
    });

    it("con la bandera, F0 inactiva o no evaluable no publica nada", async () => {
      for (const reading of [INACTIVE_F0, { status: "not_evaluable" as const, reason: "panel_not_found" as const }]) {
        const { instance } = processor({
          legitimateInterestOptions: true,
          observe: async () => observed({ legitimateInterestOptions: reading }),
        });
        const result = await instance.execute(CLAIM, signal());
        expect(reportOf(result)).not.toHaveProperty("legitimateInterestOptions");
      }
    });

    it("la lectura F1 tras rechazar se mide pero nunca entra en el informe", async () => {
      const afterReject = {
        status: "applied" as const, observedAt: OBSERVED_AT, cookies: [], webStorage: [], thirdPartyRequests: [],
        pageLoad: "complete" as const, pendingRequestCount: 0, legitimateInterestOptions: ACTIVE_F0,
      };
      const { instance } = processor({
        afterReject: true,
        legitimateInterestOptions: true,
        observe: async () => observed({ legitimateInterestOptions: INACTIVE_F0, afterReject }),
      });
      const result = await instance.execute(CLAIM, signal());
      expect(reportOf(result)).not.toHaveProperty("legitimateInterestOptions");
      expect(JSON.stringify(result)).not.toContain("interés legítimo activas tras rechazar");
    });
  });
});

describe("createPublicAuditV2BrowserProcessor afterReject diagnosis", () => {
  it("progress of consent: completed when the rejected reading entered the report, partial when it was requested and not applied", async () => {
    const applied = {
      status: "applied" as const, observedAt: OBSERVED_AT, cookies: [analyticsCookie], webStorage: [],
      thirdPartyRequests: [], pageLoad: "complete" as const, pendingRequestCount: 0,
    };
    const appliedRun = processor({ afterReject: true, observe: async () => observed({ afterReject: applied }) });
    await appliedRun.instance.execute(CLAIM, signal());
    expect(appliedRun.onProgress.mock.calls.map(([event]) => event).slice(-7)).toEqual([
      { stage: "capture", code: "started" },
      { stage: "capture", code: "completed" },
      { stage: "consent", code: "started" },
      { stage: "consent", code: "completed" },
      { stage: "luna_analysis", code: "unavailable" },
      { stage: "assembly", code: "started" },
      { stage: "assembly", code: "completed" },
    ]);

    const notApplied = processor({ afterReject: true, observe: async () => observed({ afterReject: { status: "control_not_found" } }) });
    await notApplied.instance.execute(CLAIM, signal());
    expect(notApplied.onProgress).toHaveBeenCalledWith({ stage: "consent", code: "partial" });
  });

  it.each([
    ["control_not_found", "after_reject_control_not_found"],
    ["control_ambiguous", "after_reject_control_ambiguous"],
    ["click_not_applied", "after_reject_click_not_applied"],
    ["click_uncertain", "after_reject_click_uncertain"],
    ["capture_failed", "after_reject_capture_failed"],
    ["reading_failed", "after_reject_reading_failed"],
  ] as const)("keeps the rejected phase unpublished and diagnoses the %s status with its own code", async (status, code) => {
    const { instance, onProgress } = processor({
      afterReject: true,
      observe: async () => observed({ afterReject: { status } }),
    });

    const result = await instance.execute(CLAIM, signal());

    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId, browserDiagnostic: { codes: [code, "accept_withdraw_not_attempted"] } });
    const report = (result as unknown as { report: { consentStates: Record<string, string> } }).report;
    expect(report.consentStates.rejected).toBe("unavailable");
    expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "completed" });
    expect(publishedArtifacts(result)).not.toContain("afterReject");
    expect(JSON.stringify((result as { browserDiagnostic?: unknown }).browserDiagnostic)).not.toMatch(/https?:|\/|\s/);
  });

  it.each([
    ["control_not_found", "complete", "complete"],
    ["control_not_found", "incomplete", "incomplete"],
    ["control_ambiguous", "complete", "incomplete"],
    ["click_not_applied", "complete", "incomplete"],
    ["capture_failed", "complete", "incomplete"],
  ] as const)("INC56: afterReject %s with a %s load leaves the consent stage %s", async (status, pageLoad, state) => {
    const CAPTURE = {
      snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] },
      controlNodes: [{ role: "button" as const, text: "Aceptar", domId: null }],
    };
    const { instance } = processor({
      afterReject: true,
      consentStage: true,
      readCookiePolicy: async () => ({ status: "not_read", reason: "not_found" }),
      observe: async () => observed({ afterReject: { status }, pageLoad, cookies: [analyticsCookie], consentStageCapture: CAPTURE }),
    });

    const result = await instance.execute(CLAIM, signal());

    const run = (result as unknown as { run: { stages: { stage: string; state: string }[] } }).run;
    expect(run.stages.find((item) => item.stage === "consent")?.state).toBe(state);
    const { limitations } = (result as unknown as { report: { limitations: string[] } }).report;
    expect(limitations.includes("consent_notice_not_located")).toBe(state === "complete");
  });

  it("declares the two-candidate reject ambiguity in the report only with the locator flag on (CUB2 C)", async () => {
    const ambiguity = {
      candidateCount: 2, mechanismCount: 1, perMechanismCounts: [2], roleCounts: { button: 2, link: 0 },
      positions: ["unmeasured", "unmeasured"], hiddenCount: 0, tieReason: "multiple_candidates_same_mechanism",
    };
    const reportLimitations = async (consentLocatorV2Enabled: boolean): Promise<string[]> => {
      const { instance } = processor({
        afterReject: true, consentLocatorV2Enabled,
        observe: async () => observed({ afterReject: { status: "control_ambiguous", ambiguity } as never }),
      });
      const result = await instance.execute(CLAIM, signal());
      return (result as unknown as { report: { limitations: string[] } }).report.limitations;
    };

    expect(await reportLimitations(true)).toContain("consent_reject_control_ambiguous");
    expect(await reportLimitations(false)).not.toContain("consent_reject_control_ambiguous");
  });

  it("diagnoses a requested afterReject that the observation did not return as not attempted", async () => {
    const { instance } = processor({ afterReject: true, observe: async () => observed() });

    const result = await instance.execute(CLAIM, signal());

    expect(result).toMatchObject({ outcome: "incomplete", browserDiagnostic: { codes: ["after_reject_not_attempted", "accept_withdraw_not_attempted"] } });
  });

  it("publishes no afterReject diagnosis when the flag is off, even if the observation carried no reading", async () => {
    const { instance } = processor({ observe: async () => observed() });

    const result = await instance.execute(CLAIM, signal());

    expect(result).not.toHaveProperty("browserDiagnostic");
  });

  it("publishes no afterReject diagnosis when the reading was applied", async () => {
    const { instance } = processor({
      afterReject: true,
      observe: async () => observed({
        afterReject: { status: "applied", observedAt: OBSERVED_AT, cookies: [], webStorage: [], thirdPartyRequests: [], pageLoad: "complete", pendingRequestCount: 0 },
      }),
    });

    const result = await instance.execute(CLAIM, signal());

    expect(result).not.toHaveProperty("browserDiagnostic");
  });
});

describe("createPublicAuditV2BrowserProcessor consent stage request (T2b, tarea 2)", () => {
  const CAPTURE = {
    snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] },
    controlNodes: [{ role: "button" as const, text: "Aceptar", domId: null }],
  };

  it("with the flag off, the observation input is unchanged and the report has no consent capture", async () => {
    const { instance, observe } = processor({ observe: async () => observed() });
    await instance.execute(CLAIM, signal());
    expect(observe).toHaveBeenCalledWith(CLAIM.targetUrl, expect.any(AbortSignal), expect.objectContaining({ afterReject: false }));
  });

  it("with the flag on, runs the main observation unchanged and then two independent consent loads", async () => {
    const { instance, observe, onProgress } = processor({ consentStage: true, observe: async () => observed({ consentStageCapture: CAPTURE }) });
    await instance.execute(CLAIM, signal());
    expect(observe).toHaveBeenCalledTimes(3);
    expect(observe).toHaveBeenNthCalledWith(1, CLAIM.targetUrl, expect.any(AbortSignal), expect.objectContaining({ afterReject: false }));
    expect(observe).toHaveBeenNthCalledWith(2, CLAIM.targetUrl, expect.any(AbortSignal), expect.objectContaining({ afterReject: false, consentStage: true }));
    expect(observe).toHaveBeenNthCalledWith(3, CLAIM.targetUrl, expect.any(AbortSignal), expect.objectContaining({ afterReject: false, consentStage: true }));
    expect(onProgress).not.toHaveBeenCalledWith(expect.objectContaining({ stage: "consent_stage" }));
  });

  it("with the notice probe present in both loads, the report carries consentNotice; without it the key is absent", async () => {
    const PROBE = { status: "read" as const, observedMs: 6000, firstVisibleMs: 800, withoutScrolling: true, options: ["accept" as const, "reject" as const], cookieFirstSeen: [] };
    const withProbe = { ...CAPTURE, noticeProbe: PROBE };
    const run = async (capture: typeof CAPTURE) => {
      const { instance } = processor({
        consentStage: true,
        readCookiePolicy: async () => ({ status: "not_read", reason: "not_found" }),
        observe: async () => observed({ consentStageCapture: capture }),
      });
      return (await instance.execute(CLAIM, signal())) as unknown as { report: Record<string, unknown> };
    };
    expect((await run(withProbe as typeof CAPTURE)).report.consentNotice).toEqual({
      version: 1, visible: "yes", appearedAfterMs: 800, observedMs: 6000, visibleWithoutScrolling: true,
      options: ["accept", "reject"], trackingOrder: "no_tracking_cookies", loadsAgree: true,
    });
    expect(await run(CAPTURE)).not.toHaveProperty("report.consentNotice");
  });

  it("with the flag on, a consent load that throws does not change the report and is reported as failed", async () => {
    let calls = 0;
    const { instance, onProgress } = processor({
      consentStage: true,
      observe: async () => {
        calls += 1;
        if (calls === 2) throw new Error("secret internal detail");
        return observed();
      },
    });
    const result = await instance.execute(CLAIM, signal()) as { outcome: string };
    const { instance: offInstance } = processor({ observe: async () => observed() });
    const offResult = await offInstance.execute(CLAIM, signal()) as { outcome: string };
    expect(result.outcome).toBe(offResult.outcome);
    expect(onProgress).not.toHaveBeenCalledWith(expect.objectContaining({ stage: "consent_stage" }));
    expect(JSON.stringify(result)).not.toContain("secret internal detail");
  });

  it("with the flag on, every progress event belongs to the closed core vocabulary (the worker rejects any other and aborts the job)", async () => {
    const { instance, onProgress } = processor({
      consentStage: true,
      readCookiePolicy: async () => ({ status: "not_read", reason: "not_found" }),
      observe: async () => observed({ consentStageCapture: CAPTURE }),
    });
    await instance.execute(CLAIM, signal());
    const invalid = onProgress.mock.calls
      .map(([event]) => event as { stage: string; code: string })
      .filter((event) => !isPublicAuditV2ProgressStage(event.stage) || !isPublicAuditV2ProgressCode(event.code));
    expect(invalid).toEqual([]);
  });

  it("with the flag on and a decided stage, the consent phase closes as completed through the sequence", async () => {
    const EMPTY = { snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] }, controlNodes: [] };
    const { instance, onProgress } = processor({
      consentStage: true,
      readCookiePolicy: async () => ({ status: "not_read", reason: "not_found" }),
      observe: async (_url, _signal, options) => options.consentStage === true ? observed({ consentStageCapture: EMPTY }) : observed(),
    });
    await instance.execute(CLAIM, signal());
    expect(onProgress.mock.calls.filter(([e]) => e.stage === "consent")).toEqual([
      [{ stage: "consent", code: "started" }],
      [{ stage: "consent", code: "completed" }],
    ]);
  });

  it("«no aplica» with the reject reading not applied closes the consent phase as completed, not partial (spec 21)", async () => {
    const EMPTY = { snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] }, controlNodes: [] };
    const { instance, onProgress } = processor({
      afterReject: true,
      consentStage: true,
      readCookiePolicy: async () => ({ status: "not_read", reason: "not_found" }),
      observe: async (_url, _signal, options) => options.consentStage === true
        ? observed({ consentStageCapture: EMPTY })
        : observed({ afterReject: { status: "control_not_found" } }),
    });
    await instance.execute(CLAIM, signal());
    expect(onProgress.mock.calls.filter(([e]) => e.stage === "consent")).toEqual([
      [{ stage: "consent", code: "started" }],
      [{ stage: "consent", code: "completed" }],
    ]);
  });

  it("with the flag on and a consent load that fails, the consent phase closes as failed", async () => {
    const { instance, onProgress } = processor({
      consentStage: true,
      readCookiePolicy: async () => ({ status: "not_read", reason: "not_found" }),
      observe: async (_url, _signal, options) => {
        if (options.consentStage === true) throw new Error("secret internal detail");
        return observed();
      },
    });
    await instance.execute(CLAIM, signal());
    expect(onProgress.mock.calls.filter(([e]) => e.stage === "consent").at(-1)).toEqual([{ stage: "consent", code: "failed" }]);
  });

  it("with the flag off, no consent load runs and no consent progress is emitted", async () => {
    const { instance, observe, onProgress } = processor({ observe: async () => observed() });
    await instance.execute(CLAIM, signal());
    expect(observe).toHaveBeenCalledTimes(1);
    expect(onProgress).not.toHaveBeenCalledWith(expect.objectContaining({ stage: "consent_stage" }));
  });

  it("with the flag on, the consent capture never reaches the published report (the stage is not published yet)", async () => {
    const { instance } = processor({ consentStage: true, observe: async () => observed({ consentStageCapture: CAPTURE }) });
    const report = (await instance.execute(CLAIM, signal()) as { report: unknown }).report;
    expect(JSON.stringify(report)).not.toContain("consentStage");
    expect(JSON.stringify(report)).not.toContain("Aceptar");
  });
});

describe("createPublicAuditV2BrowserProcessor cookie policy read (T2b, tarea 3b-5b)", () => {
  const LINK_CAPTURE = {
    snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
    controlNodes: [{ role: "button", text: "Rechazar" }],
    policyLinks: [{ href: "https://example.org/politica-cookies", text: "Política", location: "footer" }],
  } as const;

  it("with the consent stage and the reader, reads the policy after the two loads and keeps the decision out of progress", async () => {
    const readCookiePolicy = vi.fn(async () => ({ status: "not_read", reason: "not_found" }));
    const { instance, observe, onProgress } = processor({
      consentStage: true,
      readCookiePolicy,
      observe: async () => observed({ consentStageCapture: LINK_CAPTURE }),
    });
    const result = await instance.execute(CLAIM, signal()) as { outcome?: string };
    expect(observe).toHaveBeenCalledTimes(3);
    expect(readCookiePolicy).toHaveBeenCalledTimes(1);
    expect(readCookiePolicy).toHaveBeenCalledWith({ siteHostname: CLAIM.hostname, links: [{ href: "https://example.org/politica-cookies", text: "Política", location: "footer" }] });
    expect(onProgress).not.toHaveBeenCalledWith(expect.objectContaining({ stage: "consent_stage" }));
    expect(JSON.stringify(result)).not.toContain("politica-cookies");
  });

  it("a failing reader does not change the report and is reported as policy_failed", async () => {
    const { instance, onProgress } = processor({
      consentStage: true,
      readCookiePolicy: async () => { throw new Error("secret page detail"); },
      observe: async () => observed({ consentStageCapture: LINK_CAPTURE }),
    });
    const withFailure = await instance.execute(CLAIM, signal()) as { outcome: string };
    const { instance: plain } = processor({ consentStage: true, observe: async () => observed({ consentStageCapture: LINK_CAPTURE }) });
    const withoutReader = await plain.execute(CLAIM, signal()) as { outcome: string };
    expect(withFailure.outcome).toBe(withoutReader.outcome);
    expect(onProgress).not.toHaveBeenCalledWith(expect.objectContaining({ stage: "consent_stage" }));
    expect(JSON.stringify(withFailure)).not.toContain("secret page detail");
  });

  it("without the reader (flag off), no policy page is read and no decision progress is emitted", async () => {
    const { instance, onProgress } = processor({ consentStage: true, observe: async () => observed({ consentStageCapture: LINK_CAPTURE }) });
    await instance.execute(CLAIM, signal());
    expect(onProgress).not.toHaveBeenCalledWith(expect.objectContaining({ code: "decided" }));
    expect(onProgress).not.toHaveBeenCalledWith(expect.objectContaining({ code: "policy_failed" }));
  });
});

describe("createPublicAuditV2BrowserProcessor consent stage in the report (T5c, PR 1)", () => {
  // Cargas sin controles ni cookies: la etapa se decide como «no aplica» con la política no localizada.
  const EMPTY_CONSENT_CAPTURE = {
    snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] },
    controlNodes: [],
  };
  const afterRejectClean = {
    status: "applied" as const, observedAt: OBSERVED_AT, cookies: [], webStorage: [],
    thirdPartyRequests: [], pageLoad: "complete" as const, pendingRequestCount: 0,
  };

  it("with the flag on and the policy reader, a clean observation publishes the consent stage and an essential-complete report", async () => {
    const readCookiePolicy = vi.fn(async () => ({ status: "not_read", reason: "not_found" }));
    const { instance, onProgress } = processor({
      afterReject: true,
      consentStage: true,
      readCookiePolicy,
      observe: async (_url, _signal, options) => options.consentStage === true
        ? observed({ consentStageCapture: EMPTY_CONSENT_CAPTURE })
        : observed({ afterReject: afterRejectClean }),
    });

    const result = await instance.execute(CLAIM, signal()) as { report: Record<string, unknown> };
    const report = result.report as { consentStage?: unknown; coverage: { essentialObservationStatus: string }; score: { state: string } };

    expect(onProgress).not.toHaveBeenCalledWith(expect.objectContaining({ stage: "consent_stage" }));
    expect(report.consentStage).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads" });
    expect(report.coverage.essentialObservationStatus).toBe("complete");
    expect(report.score.state).toBe("scored");
  });

  it("with the flag on and a consent load that fails by timeout, publishes observation_failed with the browser timeout cause and keeps the report incomplete", async () => {
    let calls = 0;
    const { instance } = processor({
      afterReject: true,
      consentStage: true,
      readCookiePolicy: async () => ({ status: "not_read", reason: "not_found" }),
      observe: async (_url, _signal, options) => {
        if (options.consentStage !== true) return observed({ afterReject: afterRejectClean });
        calls += 1;
        return calls === 1 ? failedObservation : observed({ consentStageCapture: EMPTY_CONSENT_CAPTURE });
      },
    });

    const result = await instance.execute(CLAIM, signal()) as { report: Record<string, unknown> };
    const report = result.report as {
      consentStage?: unknown;
      coverage: { essentialObservationStatus: string; unobserved: Array<{ causeCode: string }> };
    };

    expect(report.consentStage).toEqual({ status: "indeterminate", motive: "observation_failed" });
    expect(report.coverage.essentialObservationStatus).toBe("incomplete");
    // El fallo de carga es un `navigation_timeout` del navegador: la causa pública es su categoría (spec de causas V2).
    expect(report.coverage.unobserved.map(({ causeCode }) => causeCode)).toEqual(["consent_browser_timeout"]);
  });

  it("with the flag on but no policy reader, the report carries no consent stage and keeps the generic cause", async () => {
    const { instance } = processor({
      afterReject: true,
      consentStage: true,
      observe: async (_url, _signal, options) => options.consentStage === true
        ? observed({ consentStageCapture: EMPTY_CONSENT_CAPTURE })
        : observed({ afterReject: afterRejectClean }),
    });

    const result = await instance.execute(CLAIM, signal()) as { report: Record<string, unknown> };
    expect(result.report).not.toHaveProperty("consentStage");
    expect((result.report as { coverage: { essentialObservationStatus: string } }).coverage.essentialObservationStatus).toBe("incomplete");
  });
});

describe("createPublicAuditV2BrowserProcessor: progreso en curso (E-2)", () => {
  const APPLIED = {
    status: "applied" as const, observedAt: OBSERVED_AT, cookies: [analyticsCookie], webStorage: [],
    thirdPartyRequests: [], pageLoad: "complete" as const, pendingRequestCount: 0,
  };

  /** Procesador con un observador que informa sus fases en curso y registra el orden de todo lo que ocurre. */
  function liveProcessor(
    script: (options: PublicAuditV2BrowserObserveOptions, log: (entry: string) => void) => Promise<PublicAuditV2BrowserObservation>,
  ) {
    const log: string[] = [];
    const instance = createPublicAuditV2BrowserProcessor({
      runner: { execute: vi.fn(networkRunner(GOOD)) } as never,
      observeBeforeChoice: async (_targetUrl, _signal, options) => script(options, (entry) => log.push(entry)),
      afterReject: true,
      catalog: CATALOG,
      onProgress: (event) => log.push(`sink:${event.stage}:${event.code}`),
      now: clock(),
      createId: randomUUID,
    });
    return { instance, log };
  }

  it("publishes capture completed and consent started while the observation is still running, then the final results", async () => {
    const { instance, log } = liveProcessor(async (options, record) => {
      record("observe:started");
      options.onPhase?.({ stage: "capture", code: "completed" });
      record("observe:between-phases");
      options.onPhase?.({ stage: "consent", code: "started" });
      record("observe:ended");
      return observed({ afterReject: APPLIED });
    });

    const result = await instance.execute(CLAIM, signal());

    expect(result).toMatchObject({ outcome: "incomplete" });
    const inCall = (marker: string) => log.indexOf(marker);
    expect(log.indexOf("sink:capture:started")).toBeLessThan(inCall("observe:started"));
    expect(log.indexOf("sink:capture:completed")).toBeGreaterThan(inCall("observe:started"));
    expect(log.indexOf("sink:capture:completed")).toBeLessThan(inCall("observe:between-phases"));
    expect(log.indexOf("sink:consent:started")).toBeGreaterThan(inCall("observe:between-phases"));
    expect(log.indexOf("sink:consent:started")).toBeLessThan(inCall("observe:ended"));
    expect(log.indexOf("sink:consent:completed")).toBeGreaterThan(inCall("observe:ended"));
    expect(log.filter((entry) => entry.startsWith("sink:")).slice(0, 4)).toEqual([
      "sink:target_resolution:started", "sink:target_resolution:completed", "sink:navigation:started", "sink:navigation:completed",
    ]);
  });

  it("a browser run that fails after the capture was read closes consent as failed, and the sequence stays valid", async () => {
    const { instance, log } = liveProcessor(async (options) => {
      options.onPhase?.({ stage: "capture", code: "completed" });
      return failedObservation;
    });

    const result = await instance.execute(CLAIM, signal());

    expect(result).toMatchObject({ outcome: "incomplete" });
    expect(log.filter((entry) => entry.startsWith("sink:consent") || entry.startsWith("sink:capture"))).toEqual([
      "sink:capture:started", "sink:capture:completed", "sink:consent:started", "sink:consent:failed",
    ]);
  });

  it("a phase that arrives out of order is a programming error: it is not converted into a report", async () => {
    const { instance } = liveProcessor(async (options) => {
      options.onPhase?.({ stage: "consent", code: "started" });
      return observed();
    });

    await expect(instance.execute(CLAIM, signal())).rejects.toBeInstanceOf(PublicAuditV2ProgressSequenceError);
  });
});

describe("createPublicAuditV2BrowserProcessor: la etapa de consentimiento usa el catálogo del procesador (Q19)", () => {
  // El catálogo de este archivo reconoce `_sa` en stats.example.net; el integrado no. Si la etapa clasificara con el
  // integrado, la cookie sería desconocida y la etapa no sería «aplicable».
  const EMPTY_CAPTURE = {
    snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] },
    controlNodes: [],
  };
  const afterRejectClean = {
    status: "applied" as const, observedAt: OBSERVED_AT, cookies: [], webStorage: [],
    thirdPartyRequests: [], pageLoad: "complete" as const, pendingRequestCount: 0,
  };

  it("clasifica las cookies de las cargas de consentimiento con el catálogo inyectado en el procesador", async () => {
    const { instance } = processor({
      afterReject: true,
      consentStage: true,
      readCookiePolicy: async () => ({ status: "not_read", reason: "not_found" }),
      observe: async (_url, _signal, options) => options.consentStage === true
        ? observed({ consentStageCapture: EMPTY_CAPTURE, cookies: [analyticsCookie] })
        : observed({ afterReject: afterRejectClean }),
    });

    const result = await instance.execute(CLAIM, signal()) as { report: { consentStage?: unknown } };

    expect(result.report.consentStage).toEqual({ status: "applicable", motive: "cookie_policy_not_located" });
  });
});

describe("createPublicAuditV2BrowserProcessor consent stage diagnosis (spec no aplica, seccion 22)", () => {
  const CAPTURE = {
    snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] },
    controlNodes: [],
  };
  const NOT_READ = async () => ({ status: "not_read", reason: "not_found" });

  it("with the flag off, the report carries no consent diagnosis", async () => {
    const { instance } = processor({ observe: async () => observed() });
    const result = await instance.execute(CLAIM, signal()) as Record<string, unknown>;
    expect(result).not.toHaveProperty("consentDiagnosis");
  });

  it("a consent load with unread storage entries emits consent_storage_read_incomplete and an indeterminate decision", async () => {
    const { instance } = processor({
      consentStage: true,
      readCookiePolicy: NOT_READ,
      observe: async (_url, _signal, options) => options.consentStage === true
        ? observed({ consentStageCapture: CAPTURE, unreadEntries: 1 })
        : observed(),
    });
    const result = await instance.execute(CLAIM, signal()) as { consentDiagnosis: unknown };
    expect(result.consentDiagnosis).toEqual({
      codes: ["consent_storage_read_incomplete"],
      decision: { status: "indeterminate", motive: "storage_read_incomplete", detail: null },
    });
  });

  it("a failed consent load keeps its closed failure code and navigation cause without copying any text", async () => {
    const { instance } = processor({
      consentStage: true,
      readCookiePolicy: NOT_READ,
      observe: async (_url, _signal, options) => options.consentStage === true
        ? ({ ...observed(), status: "failed", failureCode: "navigation_timeout", pageLoad: null, pendingRequestCount: null,
            navigationCauseCode: NAVIGATION_CAUSE_CODES[0] } as PublicAuditV2BrowserObservation)
        : observed(),
    });
    const result = await instance.execute(CLAIM, signal()) as unknown as { consentDiagnosis: { codes: string[] } };
    expect(result.consentDiagnosis.codes).toEqual(["navigation_timeout", NAVIGATION_CAUSE_CODES[0]]);
    expect(JSON.stringify(result.consentDiagnosis)).not.toContain("http");
  });

  it("a cookie policy reading that throws emits consent_policy_failed", async () => {
    const { instance } = processor({
      consentStage: true,
      readCookiePolicy: async () => { throw new Error("policy internal detail"); },
      observe: async (_url, _signal, options) => options.consentStage === true ? observed({ consentStageCapture: CAPTURE }) : observed(),
    });
    const result = await instance.execute(CLAIM, signal()) as unknown as { consentDiagnosis: { codes: string[] } };
    expect(result.consentDiagnosis.codes).toEqual(["consent_policy_failed"]);
    expect(JSON.stringify(result)).not.toContain("policy internal detail");
  });

  it("a consent load that throws keeps the closed diagnosis of the error and publishes the same indeterminate stage", async () => {
    let calls = 0;
    const { instance } = processor({
      consentStage: true,
      readCookiePolicy: NOT_READ,
      observe: async () => {
        calls += 1;
        if (calls === 2) throw new Error("secret internal detail");
        return observed();
      },
    });
    const result = await instance.execute(CLAIM, signal()) as { consentDiagnosis: unknown };
    expect(result.consentDiagnosis).toEqual({
      codes: ["observation_unexpected_error"],
      decision: { status: "indeterminate", motive: "observation_failed", detail: null },
    });
    expect(JSON.stringify(result)).not.toContain("secret internal detail");
  });
});

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-stalled-job.md
describe("createPublicAuditV2BrowserProcessor activity signal", () => {
  it("reports activity after each coordinator call, also a failed one, so a long consent phase is not a stall", async () => {
    const onActivity = vi.fn();
    const { instance, observe } = processor({
      consentStage: true,
      onActivity,
      measurePerformance: async () => { throw new Error("performance failed"); },
    });

    await instance.execute(CLAIM, signal());

    expect(observe).toHaveBeenCalledTimes(3);
    expect(onActivity).toHaveBeenCalledTimes(4);
  });
});

describe("createPublicAuditV2BrowserProcessor: bandera de Transparencia", () => {
  const measurement = {
    measurementVersion: "public-audit-transparency-v1" as const,
    observedAt: OBSERVED_AT,
    signals: PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.map((code) => ({ code, state: "not_measured" as const })),
    declaration: null,
  };
  const reportOf = (result: unknown) => (result as { report: Record<string, unknown> }).report;

  it("apagada no la pide ni la publica; encendida la pide y publica la medición", async () => {
    const off = processor({ observe: async () => observed({ transparency: measurement }) });
    expect(reportOf(await off.instance.execute(CLAIM, signal()))).not.toHaveProperty("transparencyMeasurement");
    expect(off.observe.mock.calls[0]).not.toContainEqual(expect.objectContaining({ transparency: true }));

    const on = processor({ transparency: true, observe: async () => observed({ transparency: measurement }) });
    const report = reportOf(await on.instance.execute(CLAIM, signal()));
    expect(on.observe).toHaveBeenCalledWith(CLAIM.targetUrl, expect.any(AbortSignal), expect.objectContaining({ transparency: true }));
    expect(report.transparencyMeasurement).toEqual(measurement);
  });
});

describe("tras rechazar, proveedor visto solo por intento bloqueado", () => {
  const applied = (identifier: Record<string, unknown>, attempted?: string[], cookies = [analyticsCookie], blocked = attempted) => ({
    status: "applied" as const, observedAt: OBSERVED_AT, cookies, webStorage: [], thirdPartyRequests: [],
    pageLoad: "complete" as const, pendingRequestCount: 0,
    cookielessIdentifier: identifier as never,
    ...(attempted === undefined ? {} : { cookielessAttemptedProviders: attempted }),
    ...(blocked === undefined || blocked.length === 0 ? {} : { cookielessBlockedProviders: blocked }),
  });
  const NOTHING = { status: "measured", completedProofs: ["stored"], providers: [] };
  const ANSWERED = { status: "measured", completedProofs: ["stored"], providers: [{ providerId: "synthetic-analytics", proof: "stored" }] };
  const FAILED = { status: "not_measured_failed", completedProofs: [], providers: [] };
  const ATTEMPT = applied(NOTHING, ["synthetic-analytics"]);

  async function run(...readings: ReturnType<typeof applied>[]) {
    let loads = 0;
    const { instance } = processor({ afterReject: true, observe: async () => observed({ afterReject: readings[loads++] ?? readings.at(-1)! }) });
    const result = await instance.execute(CLAIM, signal()) as unknown as {
      report: { findings: Array<{ findingCode: string }>; evidence: Array<{ type: string; phase: string; attempted?: true }> } };
    return {
      loads,
      attempted: result.report.evidence.filter((row) => row.type === "identifier_transmission" && row.phase === "rejected")
        .map((row) => row.attempted ?? false),
      accredited: result.report.findings.filter(({ findingCode }) => findingCode === "tracking_identifier_after_reject").length,
      serialized: JSON.stringify(result),
    };
  }

  it("resta con dos cargas concordantes, una sola vez y sin publicar la marca", async () => {
    const result = await run(ATTEMPT, ATTEMPT);
    expect(result).toMatchObject({ loads: 2, accredited: 1 });
    expect(result.serialized).not.toContain("cookielessAttemptedProviders");
  });

  it("vale que la segunda carga lo vea con respuesta", async () => {
    expect(await run(ATTEMPT, applied(ANSWERED))).toMatchObject({ loads: 2, accredited: 1 });
  });

  it("sin almacenamiento que repetir, hace la segunda carga solo para confirmarlo", async () => {
    const bare = applied(NOTHING, ["synthetic-analytics"], []);
    expect(await run(bare, bare)).toMatchObject({ loads: 2, accredited: 1 });
  });

  it.each([
    ["la segunda no lo ve", applied(NOTHING)],
    ["la segunda no se pudo medir", applied(FAILED)],
  ])("no resta si %s", async (_name, second) => {
    expect(await run(ATTEMPT, second)).toMatchObject({ loads: 2, accredited: 0 });
  });

  it("publica como intento solo lo que ninguna carga llegó a enviar", async () => {
    expect((await run(ATTEMPT, ATTEMPT)).attempted).toEqual([true]);
    expect((await run(ATTEMPT, applied(ANSWERED))).attempted).toEqual([false]);
    const answeredCookie = applied(NOTHING, ["synthetic-analytics"], [analyticsCookie], []);
    expect((await run(answeredCookie, answeredCookie)).attempted).toEqual([false]);
    expect((await run(ATTEMPT, answeredCookie)).attempted).toEqual([false]);
  });

  it("uno con respuesta real sigue bastando con la primera carga", async () => {
    expect((await run(applied(ANSWERED), applied(NOTHING))).accredited).toBe(1);
  });
});
