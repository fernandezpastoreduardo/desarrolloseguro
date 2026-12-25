import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  createPublicAuditCausalValidationV1,
  parsePublicAuditPublishedReportV2,
  type PublicAuditAccessibilityMeasurementV1,
} from "@desarrolloseguro/core";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import { PublicAuditV2BrowserRunFailedError } from "./public-audit-v2-browser-run-contract.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { runPublicAuditV2AccessibilityStage } from "./public-audit-v2-accessibility-stage.js";
import { loadResultFixture } from "./public-audit-v2-accessibility-confirmation-fixtures.js";
import { createPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import type { PublicAuditProcessorClaimV2 } from "./public-audit-worker-loop-v2.js";
import { networkRunner } from "./public-audit-v2-network-runner-fixtures.js";

/*
 * Medición de accesibilidad (ACC1) en el procesador V2: sin dependencia el informe no cambia; con filas, se publican en
 * `accessibilityMeasurements`; un fallo o un presupuesto de tiempo agotado produce dos filas «No evaluada» y el resto del
 * análisis no cambia ni se retrasa más allá de su presupuesto.
 */

const CLAIM: PublicAuditProcessorClaimV2 = {
  jobId: "123e4567-e89b-42d3-a456-426614174011", hostname: "example.org", profileVersion: "public-audit-v1",
  targetUrl: "https://example.org/", leaseToken: "123e4567-e89b-42d3-a456-426614174012",
  analysisId: "123e4567-e89b-42d3-a456-426614174013",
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
const ACCESSIBILITY_AT = "2026-12-16T10:05:00.000Z";

/** Dos filas medidas, construidas con la etapa real y cargas sin incidencias. */
async function measuredRows(): Promise<PublicAuditAccessibilityMeasurementV1[]> {
  const result = await runPublicAuditV2AccessibilityStage({
    targetUrl: CLAIM.targetUrl,
    observedAt: () => ACCESSIBILITY_AT,
    runLoad: async (profile, loadNumber, codes) => codes.map((code) => loadResultFixture(profile, loadNumber, code, "evaluated_pass")),
  });
  return [...result.accessibilityMeasurements];
}

type MeasureAccessibility = (targetUrl: string, signal: AbortSignal) => Promise<PublicAuditAccessibilityMeasurementV1[]>;

function processor(measureAccessibility?: MeasureAccessibility, accessibilityTimeoutMs?: number) {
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
    ...(measureAccessibility === undefined ? {} : { measureAccessibility }),
    ...(accessibilityTimeoutMs === undefined ? {} : { accessibilityTimeoutMs }),
  });
  return { instance, observe, execute };
}

const signal = () => new AbortController().signal;

type PublishedReportView = Record<string, unknown> & { findings: Array<Record<string, unknown>> };

function publishedReport(result: Awaited<ReturnType<ReturnType<typeof processor>["instance"]["execute"]>>): PublishedReportView {
  if (result.outcome !== "incomplete") throw new Error("expected incomplete");
  return result.report as PublishedReportView;
}

describe("medición de accesibilidad en el procesador V2 (ACC1)", () => {
  it("sin dependencia (bandera apagada) el informe no tiene el campo de accesibilidad", async () => {
    const { instance, observe } = processor();

    const report = publishedReport(await instance.execute(CLAIM, signal()));

    expect(Object.hasOwn(report, "accessibilityMeasurements")).toBe(false);
    expect(observe).toHaveBeenCalledTimes(1);
  });

  it("con filas válidas las publica en accessibilityMeasurements y el informe sigue siendo válido frente al parser público", async () => {
    const rows = await measuredRows();
    const measureAccessibility = vi.fn(async () => rows);
    const { instance } = processor(measureAccessibility);

    const result = await instance.execute(CLAIM, signal());

    expect(measureAccessibility).toHaveBeenCalledWith(CLAIM.targetUrl, expect.any(AbortSignal), { jobId: CLAIM.jobId });
    const report = publishedReport(result);
    expect(report.accessibilityMeasurements).toEqual(rows);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(() => parsePublicAuditPublishedReportV2(result.report, {
      run: result.run as never, causalRuleRefs: CAUSAL.causalRuleRefs, validateCausalGroup: CAUSAL.validateCausalGroup,
    })).not.toThrow();
  });

  it("un fallo de la etapa produce dos filas «No evaluada» y no altera los hallazgos", async () => {
    const withoutStage = publishedReport(await processor().instance.execute(CLAIM, signal()));
    const { instance } = processor(async () => {
      throw new PublicAuditV2BrowserRunFailedError(["runtime_failed"]);
    });

    const report = publishedReport(await instance.execute(CLAIM, signal()));

    const rows = report.accessibilityMeasurements as PublicAuditAccessibilityMeasurementV1[];
    expect(rows.map(({ profile, status }) => ({ profile, status }))).toEqual([
      { profile: "mobile", status: "not_measured_failed" },
      { profile: "desktop", status: "not_measured_failed" },
    ]);
    expect(report.findings.map(({ findingCode }) => findingCode)).toEqual(withoutStage.findings.map(({ findingCode }) => findingCode));
  });

  it("medida o no, el informe solo cambia en accesibilidad e instantes: misma nota, hallazgos, etapas y completitud", async () => {
    const comparable = (report: Record<string, unknown>) => JSON.stringify(report, (key, value: unknown) =>
      key === "accessibilityMeasurements" ? undefined
        : typeof value !== "string" ? value
          : /^\d{4}-\d{2}-\d{2}T|[0-9a-f]{64}$/u.test(value) ? "x" : value.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gu, "uuid"));
    const off = await processor().instance.execute(CLAIM, signal());
    const measured = await processor(measuredRows).instance.execute(CLAIM, signal());
    const failed = await processor(async () => { throw new Error("boom"); }).instance.execute(CLAIM, signal());

    for (const flagOn of [measured, failed]) {
      expect(flagOn.outcome).toBe(off.outcome);
      expect(Object.keys(publishedReport(flagOn)).filter((key) => key !== "accessibilityMeasurements")).toEqual(Object.keys(publishedReport(off)));
      expect(JSON.parse(comparable(publishedReport(flagOn)))).toEqual(JSON.parse(comparable(publishedReport(off))));
    }
  });

  it("si la etapa no termina dentro de su presupuesto de tiempo, las filas quedan «No evaluada» y el análisis termina", async () => {
    const hangs: MeasureAccessibility = () => new Promise<never>(() => undefined);
    const { instance } = processor(hangs, 10);

    const report = publishedReport(await instance.execute(CLAIM, signal()));

    const rows = report.accessibilityMeasurements as PublicAuditAccessibilityMeasurementV1[];
    expect(rows.map(({ status }) => status)).toEqual(["not_measured_failed", "not_measured_failed"]);
  });
});
