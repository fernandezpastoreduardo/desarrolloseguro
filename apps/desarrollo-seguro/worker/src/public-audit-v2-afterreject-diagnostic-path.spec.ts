import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { createJsonLinePublicAuditV2Diagnostic } from "./public-audit-v2-diagnostic-telemetry.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import type { PublicAuditV2AfterRejectNonAppliedStatus, PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { createPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import { createPublicAuditWorkerLoopV2 } from "./public-audit-worker-loop-v2.js";
import { networkRunner } from "./public-audit-v2-network-runner-fixtures.js";

/**
 * Recorrido completo del diagnóstico del paso de rechazo: procesador V2 real → bucle del worker real → serializador
 * de telemetría real → línea JSON. Solo el transporte de red y la observación del navegador son dobles sintéticos.
 */

const JOB_ID = "123e4567-e89b-42d3-a456-426614174060";
const claim = {
  jobId: JOB_ID,
  hostname: "example.org",
  profileVersion: "public-audit-v1",
  targetUrl: "https://example.org/",
  leaseToken: "123e4567-e89b-42d3-a456-426614174061",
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
const NETWORK_CHECKS: ScanCheck[] = [
  check("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }),
  check("DS-TLS-01", { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true }),
  check("DS-HTTP-01", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
  check("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false }),
];

const observed = (changes: Partial<PublicAuditV2BrowserObservation> = {}): PublicAuditV2BrowserObservation => ({
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0,
  observedAt: "2026-12-20T10:00:04.000Z", cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0, ...changes,
});

/** Ejecuta el recorrido con un estado del paso de rechazo y devuelve lo que llega a cada etapa. */
async function runJourney(observation: PublicAuditV2BrowserObservation) {
  const controller = new AbortController();
  const lines: string[] = [];
  // El almacén devuelve el identificador del informe que recibe, como hace el almacén real.
  const publish = vi.fn(async (_jobId: string, _leaseToken: string, value: { report: unknown }) => (value.report as { reportId: string }).reportId);
  const fail = vi.fn(async () => true);
  const observe = vi.fn(async () => observation);
  const claimNext = vi.fn().mockImplementationOnce(async () => claim).mockImplementation(async () => {
    controller.abort();
    return null;
  });
  await createPublicAuditWorkerLoopV2({
    jobStore: { claimNext, renewLease: vi.fn(async () => true), updateProgress: vi.fn(async () => true), fail },
    reportStore: { publishV2UnderLease: publish },
    createProcessor: (onProgress) => createPublicAuditV2BrowserProcessor({
      runner: { execute: vi.fn(networkRunner(NETWORK_CHECKS)) } as never,
      observeBeforeChoice: observe,
      afterReject: true,
      catalog: CATALOG,
      onProgress,
      createId: randomUUID,
      now: () => new Date("2026-12-20T10:00:04.000Z"),
    }),
    leaseDurationMs: 30_000,
    heartbeatIntervalMs: 10_000,
    idleDelayMs: 1,
    errorDelayMs: 1,
    onDiagnostic: createJsonLinePublicAuditV2Diagnostic((line) => lines.push(line)),
  }).run(controller.signal);
  return { lines, publish, fail, observe };
}

describe("diagnóstico del paso de rechazo: procesador → bucle → línea de log", () => {
  it.each([
    ["control_not_found", "after_reject_control_not_found"],
    ["control_ambiguous", "after_reject_control_ambiguous"],
    ["click_not_applied", "after_reject_click_not_applied"],
    ["click_uncertain", "after_reject_click_uncertain"],
    ["capture_failed", "after_reject_capture_failed"],
    ["reading_failed", "after_reject_reading_failed"],
  ] as const satisfies ReadonlyArray<readonly [PublicAuditV2AfterRejectNonAppliedStatus, string]>)(
    "status %s reaches the log as %s, the report is published as incomplete and the job is not failed",
    async (status, code) => {
      const { lines, publish, fail, observe } = await runJourney(observed({ afterReject: { status } }));

      expect(observe).toHaveBeenCalledWith(claim.targetUrl, expect.any(AbortSignal), expect.objectContaining({ afterReject: true }));
      expect(lines).toHaveLength(2);
      expect(JSON.parse(lines[0]!)).toEqual({
        type: "public_audit_v2_diagnostic", jobId: JOB_ID, stage: "processor",
        code: "public_browser_observation_incomplete", browserCodes: [code, "accept_withdraw_not_attempted"],
      });
      expect(JSON.parse(lines[1]!)).toEqual({
        type: "public_audit_v2_diagnostic", jobId: JOB_ID, stage: "publish", code: "public_report_published",
        reportId: expect.any(String), consentStatus: "none",
      });
      expect(lines[0]).not.toContain("example.org");
      expect(lines[0]).not.toContain("https");
      expect(publish).toHaveBeenCalledOnce();
      expect(JSON.stringify(publish.mock.calls)).not.toContain(code);
      expect(fail).not.toHaveBeenCalled();
    },
  );

  it("a requested reading that never arrived reaches the log as after_reject_not_attempted", async () => {
    const { lines, publish, fail } = await runJourney(observed());

    expect(lines.map((line) => JSON.parse(line))).toEqual([{
      type: "public_audit_v2_diagnostic", jobId: JOB_ID, stage: "processor",
      code: "public_browser_observation_incomplete", browserCodes: ["after_reject_not_attempted", "accept_withdraw_not_attempted"],
    }, {
      type: "public_audit_v2_diagnostic", jobId: JOB_ID, stage: "publish", code: "public_report_published",
      reportId: expect.any(String), consentStatus: "none",
    }]);
    expect(publish).toHaveBeenCalledOnce();
    expect(fail).not.toHaveBeenCalled();
  });

  it("an applied reading writes no diagnostic line", async () => {
    const { lines, publish, fail } = await runJourney(observed({
      afterReject: { status: "applied", observedAt: "2026-12-20T10:00:05.000Z", cookies: [], webStorage: [], thirdPartyRequests: [], pageLoad: "complete", pendingRequestCount: 0 },
    }));

    // Solo el evento de informe publicado: la lectura aplicada no produce diagnóstico de captura.
    expect(lines.map((line) => JSON.parse(line).code)).toEqual(["public_report_published"]);
    expect(fail).not.toHaveBeenCalled();
    expect(publish).toHaveBeenCalledOnce();
  });
});
