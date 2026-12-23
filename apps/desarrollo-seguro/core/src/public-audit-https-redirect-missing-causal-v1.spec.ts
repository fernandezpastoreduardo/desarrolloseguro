import { describe, expect, it } from "vitest";
import { validatePublicAuditCausalGroupV1 } from "./public-audit-causal-validation-v1.js";

const FINDING_ID = "f0000000-0000-4000-8000-000000000001";
const EVIDENCE_REF = "f0000000-0000-4000-8000-000000000002";

const measurement = {
  kind: "transport_http_homepage",
  evidenceRef: EVIDENCE_REF,
  phase: "before_consent",
  checkpoint: "initial",
  hostname: "example.org",
  observedAt: "2026-12-23T10:00:05.000Z",
  scheme: "http",
  statusCode: 200,
};

const publishedRow = {
  evidenceRef: EVIDENCE_REF,
  type: "transport_http_homepage",
  phase: "before_consent",
  observedAt: "2026-12-23T10:00:05.000Z",
  hostname: "example.org",
  scheme: "http",
  statusCode: 200,
};

const finding = {
  findingId: FINDING_ID,
  findingCode: "https_redirect_missing",
  classification: "technical",
  phase: "before_consent",
  status: "accredited",
  severity: "grave",
  certainty: "confirmed",
  evidenceRefs: [EVIDENCE_REF],
  sourceRefs: [],
  legalBasisRefs: [],
};

const group = {
  factGroupRef: `https-redirect-missing-${FINDING_ID}`,
  causalRuleRef: "https_redirect_missing_v1",
  findingIds: [FINDING_ID],
  evidenceRefs: [EVIDENCE_REF],
};

function context(overrides: { findings?: unknown[]; evidence?: unknown[]; measured?: unknown[] } = {}) {
  return {
    run: { deterministicMeasurements: { evidence: overrides.measured ?? [measurement] } },
    findings: overrides.findings ?? [finding],
    evidence: overrides.evidence ?? [publishedRow],
  } as never;
}

describe("public audit causal validation v1: https_redirect_missing_v1", () => {
  it("accepts an accredited finding that the measured plain-http row proves", () => {
    expect(validatePublicAuditCausalGroupV1(group as never, context())).toBe(true);
  });

  it("rejects a finding whose status is only a candidate", () => {
    const candidate = { ...finding, status: "candidate" };
    expect(validatePublicAuditCausalGroupV1(group as never, context({ findings: [candidate] }))).toBe(false);
  });

  it("rejects a finding whose severity no longer matches the rule", () => {
    const softened = { ...finding, severity: "moderada" };
    expect(validatePublicAuditCausalGroupV1(group as never, context({ findings: [softened] }))).toBe(false);
  });

  it("rejects a published row that does not match the measured status code", () => {
    const altered = { ...publishedRow, statusCode: 404 };
    expect(validatePublicAuditCausalGroupV1(group as never, context({ evidence: [altered] }))).toBe(false);
  });

  it("rejects the finding when the measured response was an error (no 2xx to prove)", () => {
    const notFound = { ...measurement, statusCode: 404 };
    expect(validatePublicAuditCausalGroupV1(group as never, context({ measured: [notFound], evidence: [{ ...publishedRow, statusCode: 404 }] })))
      .toBe(false);
  });

  it("rejects a finding that cites evidence outside its group", () => {
    const otherRef = "f0000000-0000-4000-8000-000000000009";
    const mismatched = { ...finding, evidenceRefs: [otherRef] };
    expect(validatePublicAuditCausalGroupV1(group as never, context({ findings: [mismatched] }))).toBe(false);
  });
});
