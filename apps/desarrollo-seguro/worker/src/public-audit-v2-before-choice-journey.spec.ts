/** Recorrido de P6 y P7: de lo observado en las dos cargas limpias al informe publicado y validado. */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { createClarityEvidenceSealer } from "./public-audit-clarity-evidence-seal.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { withNetworkPhases } from "./public-audit-v2-network-runner-fixtures.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

const CLAIM = {
  jobId: "123e4567-e89b-42d3-a456-426614174001", hostname: "example.org", profileVersion: "public-audit-v1" as const,
  targetUrl: "https://example.org/", leaseToken: "123e4567-e89b-42d3-a456-426614174002",
  analysisId: "123e4567-e89b-42d3-a456-426614174003",
};
const check = (controlId: string, evidence: Record<string, unknown>) => ({ controlId, evidence }) as ScanCheck;
const CHECKS: ScanCheck[] = [
  check("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }),
  check("DS-TLS-01", { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true }),
  check("DS-HTTP-01", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
  check("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false }),
];
const SENT = {
  hostname: "www.google-analytics.com", party: "third", method: "POST", resourceType: "ping", outcome: "blocked",
  identifiers: ["user"], data: ["page_url"], contentStatus: "decoded", requests: 1,
} as const;
const RECAPTCHA = { stored: [], recaptcha: { persistentCookie: false, protectedAction: "absent" } };

const observed = (rows: readonly unknown[], stored: unknown): PublicAuditV2BrowserObservation => ({
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0,
  observedAt: "2026-12-16T10:00:04.000Z", cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0,
  unreadEntries: 0, beforeChoiceConnections: { version: 1, rows }, beforeChoiceStored: stored,
  consentStageCapture: {
    snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] }, controlNodes: [],
    noticeProbe: { status: "read", observedMs: 6000, firstVisibleMs: null, withoutScrolling: null, options: [], unclassifiedOverlay: false, cookieFirstSeen: [] },
  },
}) as unknown as PublicAuditV2BrowserObservation;

async function run(load: PublicAuditV2BrowserObservation, withKey = true) {
  let tick = Date.parse("2026-12-16T10:00:00.000Z");
  const instance = createPublicAuditV2BrowserProcessor({
    runner: { execute: withNetworkPhases(async () => ({ checks: CHECKS })) } as never,
    observeBeforeChoice: async () => structuredClone(load),
    consentStage: true,
    ...(withKey ? { sealClarityEvidence: createClarityEvidenceSealer(Buffer.alloc(32, 1)) } : {}),
    readCookiePolicy: (async () => ({ status: "not_read", reason: "not_found" })) as never,
    catalog: createDefaultPublicAuditTrackerCatalogV2(),
    onProgress: () => undefined,
    now: () => new Date((tick += 1_000)),
    createId: randomUUID,
  });
  const result = await instance.execute(CLAIM, new AbortController().signal);
  if (result.outcome === "failed") throw new Error(`failed: ${JSON.stringify(result)}`);
  return result as unknown as {
    clarityEvidence?: { control?: string; load: number; result: string }[];
    report: {
      beforeChoiceConnections?: { evidence?: string };
      score: { dimensions: { privacy: unknown }; controls: { controlId: string }[] };
    };
  };
}

const control = (result: Awaited<ReturnType<typeof run>>, id: string) =>
  result.report.score.controls.find(({ controlId }) => controlId === id);

describe("P6 y P7 en el informe publicado", () => {
  it("restan 50 cada uno y guardan un registro cifrado por carga", async () => {
    const result = await run(observed([SENT], RECAPTCHA));

    expect(control(result, "P6")).toEqual({ controlId: "P6", status: "failed", deduction: 50 });
    expect(control(result, "P7")).toEqual({ controlId: "P7", status: "failed", deduction: 50 });
    expect(result.report.beforeChoiceConnections?.evidence).toBe("stored");
    expect(result.report.score.dimensions.privacy).toEqual({ status: "scored", score: 0 });
    expect(result.clarityEvidence?.map(({ control: id, load, result: status }) => [id, load, status])).toEqual([
      ["P6", 1, "failed"], ["P6", 2, "failed"], ["P7", 1, "failed"], ["P7", 2, "failed"],
    ]);
  });

  it("reCAPTCHA hacia google.com con identificador resta una sola vez", async () => {
    const result = await run(observed([{ ...SENT, hostname: "www.google.com", service: "recaptcha" }], RECAPTCHA));

    expect(control(result, "P6")).toEqual({ controlId: "P6", status: "not_applicable", deduction: 0 });
    expect(control(result, "P7")).toEqual({ controlId: "P7", status: "failed", deduction: 50 });
    expect(result.report.score.dimensions.privacy).toEqual({ status: "scored", score: 50 });
  });

  it("sin clave no restan, no guardan registro y el informe lo distingue", async () => {
    const result = await run(observed([SENT], RECAPTCHA), false);

    for (const id of ["P6", "P7"]) {
      expect(control(result, id))
        .toEqual({ controlId: id, status: "not_evaluated", deduction: 0, observation: "evidence_not_stored" });
    }
    expect(result.clarityEvidence).toBeUndefined();
    expect(result.report.beforeChoiceConnections).not.toHaveProperty("evidence");
  });
});
