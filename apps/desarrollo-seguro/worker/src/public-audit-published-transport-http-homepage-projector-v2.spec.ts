import { describe, expect, it } from "vitest";
import { projectPublicAuditPublishedEvidenceV2 } from "./public-audit-published-evidence-projector-v2.js";

const REQUEST_ID = "e0000000-0000-4000-8000-000000000001";
const EVIDENCE_REF = "e0000000-0000-4000-8000-000000000002";

/** Facts with no branches: the transport row is self-contained and needs no capture correlation. */
const facts = { contractVersion: 2, requestId: REQUEST_ID, branches: [] } as never;

function measurements(evidence: unknown[]) {
  return {
    policyVersion: "public-audit-deterministic-measurements-v1",
    requestId: REQUEST_ID,
    observations: [],
    evidence,
  } as never;
}

const transportMeasurement = {
  kind: "transport_http_homepage",
  evidenceRef: EVIDENCE_REF,
  phase: "before_consent",
  checkpoint: "initial",
  hostname: "example.org",
  observedAt: "2026-12-23T10:00:00.000Z",
  scheme: "http",
  statusCode: 200,
};

describe("public audit published evidence projector v2: transport_http_homepage", () => {
  it("publishes the measured plain-http homepage as a transport row with only its allowed fields", () => {
    const projection = projectPublicAuditPublishedEvidenceV2(facts, measurements([transportMeasurement]));
    expect(projection.evidence).toEqual([
      {
        evidenceRef: EVIDENCE_REF,
        phase: "before_consent",
        observedAt: "2026-12-23T10:00:00.000Z",
        type: "transport_http_homepage",
        hostname: "example.org",
        scheme: "http",
        statusCode: 200,
      },
    ]);
  });

  it("publishes no transport row when the flag is off, so the evidence list does not change", () => {
    const projection = projectPublicAuditPublishedEvidenceV2(facts, measurements([]));
    expect(projection.evidence).toEqual([]);
    expect(projection.dataFlows).toEqual([]);
    expect(projection.recipientObservationStatus).toBe("unknown");
  });

  it("rejects a transport measurement whose request does not match the facts", () => {
    const foreignFacts = { contractVersion: 2, requestId: "e0000000-0000-4000-8000-000000000009", branches: [] } as never;
    expect(() => projectPublicAuditPublishedEvidenceV2(foreignFacts, measurements([transportMeasurement])))
      .toThrow("public_audit_published_evidence_projector_v2_invalid");
  });
});
