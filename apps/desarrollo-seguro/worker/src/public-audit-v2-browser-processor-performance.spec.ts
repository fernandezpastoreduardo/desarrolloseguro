import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { parsePublicAuditPublishedReportV2, createPublicAuditCausalValidationV1, type PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import { PublicAuditV2BrowserRunFailedError } from "./public-audit-v2-browser-run-contract.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { mapPerformanceStageRow } from "./public-audit-v2-performance-stage-row.js";
import { createPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import type { PublicAuditProcessorClaimV2 } from "./public-audit-worker-loop-v2.js";
import { networkRunner } from "./public-audit-v2-network-runner-fixtures.js";

/*
 * Etapa de rendimiento (tarea 7b) en el procesador V2: sin bandera no cambia nada; con filas, se publican con su
 * evidencia; un fallo de la etapa produce dos filas not_measured_failed y el resto del informe no cambia.
 */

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
const check = (controlId: string, evidence: Record<string, unknown>) => ({ controlId, evidence }) as ScanCheck;
const GOOD: ScanCheck[] = [
  check("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }),
  check("DS-TLS-01", { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true }),
  check("DS-HTTP-01", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
  check("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false }),
];
const OBSERVED_AT = "2026-12-16T10:00:04.000Z";
const observed: PublicAuditV2BrowserObservation = {
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0,
  observedAt: OBSERVED_AT, cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0,
};
const CAUSAL = createPublicAuditCausalValidationV1();
const PERFORMANCE_AT = "2026-12-16T10:05:00.000Z";
const REFS = { mobile: "7d2f0c3a-6b1e-4f58-9a2d-1c3b4e5f6a7b", desktop: "8e3a1d4b-7c2f-4a69-8b3e-2d4c5f6a7b8c" };

/** Dos filas medidas, construidas con el mapeo real de la etapa (puntuación incluida). */
function measuredRows(): PublicAuditPerformanceMeasurementV1[] {
  const metrics = { fcpMs: 1000, lcpMs: 1500, tbtMs: 50, cls: 0.01, ttfbMs: 200, transferBytes: 500_000 };
  return [
    mapPerformanceStageRow({ status: "measured", profile: "mobile", throttling: "mobile_slow_4g_cpu4x", metrics },
      { evidenceRef: REFS.mobile, observedAt: PERFORMANCE_AT }),
    mapPerformanceStageRow({ status: "measured", profile: "desktop", throttling: "none", metrics },
      { evidenceRef: REFS.desktop, observedAt: PERFORMANCE_AT }),
  ];
}

function processor(measurePerformance?: (targetUrl: string, signal: AbortSignal) => Promise<PublicAuditPerformanceMeasurementV1[]>) {
  let tick = Date.parse("2026-12-16T10:00:00.000Z");
  const execute = vi.fn(networkRunner(GOOD));
  const observe = vi.fn(async () => observed);
  const instance = createPublicAuditV2BrowserProcessor({
    runner: { execute } as never,
    observeBeforeChoice: observe,
    catalog: CATALOG,
    onProgress: vi.fn(),
    now: () => new Date((tick += 1_000)),
    createId: randomUUID,
    ...(measurePerformance === undefined ? {} : { measurePerformance }),
  });
  return { instance, observe, execute };
}

const signal = () => new AbortController().signal;

type PublishedReportView = Record<string, unknown> & {
  evidence: Array<Record<string, unknown>>;
  findings: Array<Record<string, unknown>>;
};

function publishedReport(result: Awaited<ReturnType<ReturnType<typeof processor>["instance"]["execute"]>>): PublishedReportView {
  if (result.outcome !== "incomplete") throw new Error("expected incomplete");
  return result.report as PublishedReportView;
}

describe("etapa de rendimiento en el procesador V2 (tarea 7b)", () => {
  it("sin dependencia (bandera apagada) el informe no tiene campo ni evidencia de rendimiento", async () => {
    const { instance, observe } = processor();

    const result = await instance.execute(CLAIM, signal());

    const report = publishedReport(result);
    expect(Object.hasOwn(report, "performanceMeasurements")).toBe(false);
    expect(report.evidence.some(({ type }) => type === "performance_measurement")).toBe(false);
    expect(observe).toHaveBeenCalledTimes(1);
  });

  it("con filas, las publica con su evidencia y el informe completo sigue siendo válido frente al parser público", async () => {
    const measurePerformance = vi.fn(async () => measuredRows());
    const { instance } = processor(measurePerformance);

    const result = await instance.execute(CLAIM, signal());

    expect(measurePerformance).toHaveBeenCalledWith(CLAIM.targetUrl, expect.any(AbortSignal), { jobId: CLAIM.jobId });
    const report = publishedReport(result);
    expect(report.performanceMeasurements).toEqual(measuredRows());
    const performanceEvidence = report.evidence.filter(({ type }) => type === "performance_measurement");
    expect(performanceEvidence).toEqual([
      expect.objectContaining({ evidenceRef: REFS.mobile, profile: "mobile", status: "measured", observedAt: PERFORMANCE_AT, phase: "before_consent" }),
      expect.objectContaining({ evidenceRef: REFS.desktop, profile: "desktop", status: "measured", observedAt: PERFORMANCE_AT, phase: "before_consent" }),
    ]);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(() => parsePublicAuditPublishedReportV2(result.report, {
      run: result.run as never, causalRuleRefs: CAUSAL.causalRuleRefs, validateCausalGroup: CAUSAL.validateCausalGroup,
    })).not.toThrow();
  });

  it("filas que no cumplen el contrato se tratan como fallo de la etapa y el análisis sigue completo", async () => {
    const withoutStage = publishedReport(await processor().instance.execute(CLAIM, signal()));
    const { instance } = processor(async () => [measuredRows()[0]!]);

    const result = await instance.execute(CLAIM, signal());

    const report = publishedReport(result);
    expect((report.performanceMeasurements as PublicAuditPerformanceMeasurementV1[]).map(({ status }) => status))
      .toEqual(["not_measured_failed", "not_measured_failed"]);
    expect(report.findings.map(({ findingCode }) => findingCode)).toEqual(withoutStage.findings.map(({ findingCode }) => findingCode));
  });

  it("un fallo de la etapa produce dos filas not_measured_failed y no altera la observación ni los hallazgos", async () => {
    const withoutStage = publishedReport(await processor().instance.execute(CLAIM, signal()));
    const { instance } = processor(async () => {
      throw new PublicAuditV2BrowserRunFailedError(["runtime_failed"]);
    });

    const report = publishedReport(await instance.execute(CLAIM, signal()));

    const rows = report.performanceMeasurements as PublicAuditPerformanceMeasurementV1[];
    expect(rows.map(({ profile, status, score, throttling }) => ({ profile, status, score, throttling }))).toEqual([
      { profile: "mobile", status: "not_measured_failed", score: null, throttling: "mobile_slow_4g_cpu4x" },
      { profile: "desktop", status: "not_measured_failed", score: null, throttling: "none" },
    ]);
    expect(rows.every(({ metrics }) => Object.values(metrics).every((value) => value === null))).toBe(true);
    expect(report.evidence.filter(({ type }) => type === "performance_measurement").map(({ evidenceRef }) => evidenceRef))
      .toEqual(rows.map(({ evidenceRef }) => evidenceRef));
    // Los identificadores y marcas de tiempo cambian entre ejecuciones; se comparan los hechos publicados.
    const factsOf = (value: Record<string, unknown>) => ({
      findings: (value.findings as Array<Record<string, unknown>>).map(({ findingCode, status, classification, severity }) => ({ findingCode, status, classification, severity })),
      summaryCode: value.summaryCode,
      timeline: (value.timeline as Array<Record<string, unknown>>).map(({ stage, state, causeCode }) => ({ stage, state, causeCode })),
      observations: (value.observations as Array<Record<string, unknown>>).map(({ controlId, outcome }) => ({ controlId, outcome })),
    });
    expect(factsOf(report)).toEqual(factsOf(withoutStage));
  });
});
