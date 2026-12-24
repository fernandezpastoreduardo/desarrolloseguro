import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import type { PublicAuditDeterministicBaselineV1, PublicAuditDeterministicControlObservationV1 as Observation } from "./public-audit-deterministic-baseline-v1.js";
import { adaptPublicAuditBaselineToCaptureInputV2 } from "./public-audit-baseline-adapter-v2.js";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";

const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174060",
  runId: "123e4567-e89b-42d3-a456-426614174061",
  requestId: "123e4567-e89b-42d3-a456-426614174062",
};
const T = "2026-12-24T10:00:05.000Z";

const ok = (controlId: Observation["controlId"], evidence: Observation["evidence"]): Observation =>
  ({ controlId, status: "observed", evidence, causeCode: null, missingFields: [] });

/** Línea base real de la sonda con una sola fila de cabeceras fallida con el código dado. */
function baselineWithHeaderProbeFailure(causeCode: string): PublicAuditDeterministicBaselineV1 {
  return {
    policyVersion: "public-audit-deterministic-baseline-v1", hostname: "example.org",
    observations: [
      ok("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 1 }),
      ok("DS-TLS-01", { certificateValid: true, hostnameMatches: true, protocol: "TLSv1.3" }),
      ok("DS-HTTP-01", { statusCode: 200, redirectedToHttps: false, finalScheme: "https" }),
      { controlId: "DS-HDR-01", status: "unknown", evidence: {}, causeCode: causeCode as Observation["causeCode"], missingFields: [] },
    ],
    budget: { requestsCount: 4, bytesCount: 100, causeCode: null },
    coverage: { complete: false, controls: [] },
  };
}

describe("observation causes, end to end from the header probe to the published report", () => {
  it("publishes the real header probe cause on the DS-HDR-01 measurement of the report", () => {
    const capture = adaptPublicAuditBaselineToCaptureInputV2(
      baselineWithHeaderProbeFailure("redirect_path_not_allowlisted"), IDS, T,
    );
    expect(capture.headers).toEqual({ state: "unavailable", cause: "headers_redirect_path_not_observed" });

    const { report, captureFacts } = assemblePublicAuditBaselineAggregateV2({
      capture, reportId: randomUUID(), startedAt: "2026-12-24T10:00:00.000Z",
      completedAt: "2026-12-24T10:00:10.000Z", createId: randomUUID,
    });

    expect(captureFacts.branches[0].phases[0].causes.headers).toBe("headers_redirect_path_not_observed");
    const headerRow = report.deterministicMeasurements.observations.find((row) =>
      row.controlId === "DS-HDR-01" && row.phase === "before_consent");
    expect(headerRow).toMatchObject({ controlId: "DS-HDR-01", causeCode: "headers_redirect_path_not_observed" });
    expect(JSON.parse(JSON.stringify(report)).deterministicMeasurements).toEqual(report.deterministicMeasurements);
  });
});
