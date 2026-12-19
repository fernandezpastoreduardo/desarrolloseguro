import { describe, expect, it } from "vitest";
import { parsePublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";

const REF = "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f";

function parse(evidence: unknown) {
  return parsePublicAuditPublishedEvidenceV1({
    evidence: [evidence],
    dataFlows: [],
    sourceRefs: [],
    recipientObservationStatus: "unknown",
  } as never);
}

const ROW = {
  evidenceRef: REF,
  type: "performance_measurement",
  phase: "before_consent",
  observedAt: "2026-12-19T10:00:00.000Z",
  profile: "mobile",
  status: "measured",
};

describe("evidencia publicada performance_measurement", () => {
  it("acepta una fila por perfil con perfil y estado, sin URLs ni valores", () => {
    const parsed = parse(ROW);
    expect(parsed.evidence).toEqual([ROW]);
  });

  it("acepta los estados no medidos", () => {
    expect(() => parse({ ...ROW, profile: "desktop", status: "not_measured_budget" })).not.toThrow();
    expect(() => parse({ ...ROW, status: "not_measured_failed" })).not.toThrow();
  });

  it("rechaza campos extra, perfiles, estados y fases desconocidos", () => {
    expect(() => parse({ ...ROW, url: "https://example.net/a.js" })).toThrow();
    expect(() => parse({ ...ROW, profile: "tablet" })).toThrow();
    expect(() => parse({ ...ROW, status: "unknown" })).toThrow();
    expect(() => parse({ ...ROW, phase: "accepted" })).toThrow();
  });
});
