import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import { createJsonLinePublicAuditV2Diagnostic } from "./public-audit-v2-diagnostic-telemetry.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { publishPublicAuditV2Transparency } from "./public-audit-v2-transparency-stage.js";
import { createPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import { createPublicAuditWorkerLoopV2, type PublicAuditProcessorClaimV2 } from "./public-audit-worker-loop-v2.js";
import { networkRunner } from "./public-audit-v2-network-runner-fixtures.js";
import type { ScanCheck } from "@desarrolloseguro/persistence";

/* El resultado con Transparencia pasa por el bucle real del worker (`parseProcessorResult`). */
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

async function published(transparency: boolean) {
  const claim = { jobId: CLAIM.jobId, hostname: CLAIM.hostname, profileVersion: CLAIM.profileVersion, targetUrl: CLAIM.targetUrl, leaseToken: CLAIM.leaseToken };
  const stop = new AbortController();
  const reports: Array<Record<string, unknown>> = [];
  const failures: unknown[] = [];
  let claimed = false;
  const lines: string[] = [];
  let tick = Date.parse("2026-12-16T10:00:00.000Z");
  await createPublicAuditWorkerLoopV2({
    onDiagnostic: createJsonLinePublicAuditV2Diagnostic((line) => { lines.push(line); }),
    jobStore: {
      claimNext: async () => { if (!claimed) { claimed = true; return claim; } stop.abort(); return null; },
      renewLease: async () => true, updateProgress: async () => true,
      fail: async (...input: unknown[]) => { failures.push(input); return true; },
    } as never,
    reportStore: {
      publishV2UnderLease: async (_job: string, _lease: string, aggregate: { report: Record<string, unknown> }) => {
        reports.push(aggregate.report);
        return randomUUID();
      },
    } as never,
    createProcessor: (onProgress) => createPublicAuditV2BrowserProcessor({
      runner: { execute: vi.fn(networkRunner(GOOD)) } as never,
      observeBeforeChoice: async () => ({
        ...observed, ...(transparency ? {
          transparency: publishPublicAuditV2Transparency(null, null, OBSERVED_AT, () => undefined),
          transparencyUnmeasured: ["TR-A1:loads_disagree" as const],
        } : {}),
      }),
      catalog: CATALOG, onProgress, transparency,
      now: () => new Date((tick += 1_000)), createId: randomUUID,
    }),
  }).run(stop.signal);
  const causes = lines.map((line) => JSON.parse(line) as { code: string; transparencyCauses?: string[] })
    .filter(({ code }) => code === "public_transparency_unmeasured").map((event) => event.transparencyCauses);
  return { reports, failures, causes };
}

describe("Transparencia por el bucle del worker", () => {
  it("se publica sin medir nada y no cambia nota, estado ni cobertura", async () => {
    const off = await published(false);
    const on = await published(true);

    expect(on.failures).toEqual([]);
    // La causa llega al registro del worker y no al informe.
    expect(on.causes).toEqual([["TR-A1:loads_disagree"]]);
    expect(off.causes).toEqual([]);
    expect(JSON.stringify(on.reports)).not.toContain("loads_disagree");
    expect(on.reports).toHaveLength(1);
    expect(on.reports[0]).toHaveProperty("transparencyMeasurement.signals");
    for (const key of ["status", "summaryCode", "score", "rubric", "coverage"]) {
      // Los identificadores de cada ejecución son aleatorios.
      const comparable = (value: unknown) => JSON.stringify(value).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gu, "uuid");
      expect(comparable(on.reports[0]![key]), key).toBe(comparable(off.reports[0]![key]));
    }
  });
});
