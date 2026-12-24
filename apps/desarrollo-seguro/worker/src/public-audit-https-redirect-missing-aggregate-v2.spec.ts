import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";

const T = "2026-12-15T10:00:05.000Z";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174040",
  runId: "123e4567-e89b-42d3-a456-426614174041",
  requestId: "123e4567-e89b-42d3-a456-426614174042",
};

function capture(): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: "example.org", observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
  };
}

/** Hecho `transport_http_homepage` de la portada por http:// con el código dado (lo que produce la sonda). */
function transportRow(statusCode: number): Record<string, unknown> {
  return {
    kind: "transport_http_homepage",
    evidenceRef: randomUUID(),
    phase: "before_consent",
    checkpoint: "initial",
    hostname: "example.org",
    observedAt: T,
    scheme: "http",
    statusCode,
  };
}

function aggregate(transportHttpHomepage?: readonly unknown[]) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: capture(),
    ...(transportHttpHomepage === undefined ? {} : { transportHttpHomepage }),
    reportId: randomUUID(),
    startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z",
    createId: randomUUID,
  });
}

describe("assemblePublicAuditBaselineAggregateV2: https_redirect_missing (variant A)", () => {
  it("adds the accredited grave technical finding when the homepage answered 200 over http", () => {
    const { report } = aggregate([transportRow(200)]);
    const finding = report.findings.find(({ findingCode }) => findingCode === "https_redirect_missing");
    expect(finding).toMatchObject({
      status: "accredited", severity: "grave", classification: "technical", certainty: "confirmed", phase: "before_consent",
    });
    expect(report.factGroups).toContainEqual(expect.objectContaining({
      causalRuleRef: "https_redirect_missing_v1", findingIds: [finding!.findingId],
    }));
  });

  it("produces no finding when the http homepage answered an error", () => {
    const { report } = aggregate([transportRow(404)]);
    expect(report.findings.map(({ findingCode }) => findingCode)).not.toContain("https_redirect_missing");
    expect(report.factGroups.map(({ causalRuleRef }) => causalRuleRef)).not.toContain("https_redirect_missing_v1");
  });

  it("produces no finding and no transport row when the flag is off (input absent)", () => {
    const { report } = aggregate();
    expect(report.findings.map(({ findingCode }) => findingCode)).not.toContain("https_redirect_missing");
  });
});

describe("assemblePublicAuditBaselineAggregateV2: accredited_findings with incomplete observation", () => {
  // Sin navegador ni etapa de consentimiento la observación esencial queda incompleta, pero el hallazgo HTTP acreditado
  // debe seguir definiendo el resumen (lo que exige el parser: audit_incomplete no admite hallazgos acreditados).
  it("sets summaryCode to accredited_findings when the essential observation is incomplete", () => {
    const { run, report } = aggregate([transportRow(200)]);
    expect(run.coverage.essentialObservationStatus).toBe("incomplete");
    expect(report.summaryCode).toBe("accredited_findings");
    expect(report.findings).toContainEqual(expect.objectContaining({
      findingCode: "https_redirect_missing", status: "accredited",
    }));
  });
});
