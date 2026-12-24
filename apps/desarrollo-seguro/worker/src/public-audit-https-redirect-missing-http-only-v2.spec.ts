import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";

const T = "2026-12-15T10:00:05.000Z";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174050",
  runId: "123e4567-e89b-42d3-a456-426614174051",
  requestId: "123e4567-e89b-42d3-a456-426614174052",
};

/** Portada servida solo por http:// sin redirección: el adaptador no observa respuesta final https (DS-HTTP-01 finalScheme http). */
function httpOnlyCapture(): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: "example.org", observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "unavailable", cause: "http_metadata_unavailable" },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
  };
}

function transportRow(statusCode: number): Record<string, unknown> {
  return {
    kind: "transport_http_homepage", evidenceRef: randomUUID(), phase: "before_consent", checkpoint: "initial",
    hostname: "example.org", observedAt: T, scheme: "http", statusCode,
  };
}

describe("https_redirect_missing con portada solo http (caso real del laboratorio)", () => {
  it("publica el hallazgo acreditado cuando la portada http responde 200 y la captura https no existe", () => {
    const { report } = assemblePublicAuditBaselineAggregateV2({
      capture: httpOnlyCapture(),
      transportHttpHomepage: [transportRow(200)],
      reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z", completedAt: "2026-12-15T10:00:10.000Z",
      createId: randomUUID,
    });
    expect(report.findings.map(({ findingCode }) => findingCode)).toContain("https_redirect_missing");
    expect(report.evidence.map(({ type }) => type)).toContain("transport_http_homepage");
  });
});
