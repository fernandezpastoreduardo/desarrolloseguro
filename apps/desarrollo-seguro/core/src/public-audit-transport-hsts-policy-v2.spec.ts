import { describe, expect, it } from "vitest";
import { parsePublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";
import { parseTransportHstsPolicyEvidenceV2 } from "./public-audit-transport-hsts-policy-v2.js";

const REF = "b0000000-0000-4000-8000-000000000001";

function active(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: "transport_hsts_policy",
    evidenceRef: REF,
    phase: "before_consent",
    checkpoint: "initial",
    hostname: "example.org",
    observedAt: "2026-12-23T10:00:05.000Z",
    state: "active",
    maxAgeSeconds: 31536000,
    includeSubDomains: true,
    ...overrides,
  };
}

const notObserved = { ...active(), state: "not_observed", maxAgeSeconds: null, includeSubDomains: null };

describe("parseTransportHstsPolicyEvidenceV2 (HSTS-2)", () => {
  it("accepts an active policy with a positive max-age and a boolean includeSubDomains", () => {
    expect(parseTransportHstsPolicyEvidenceV2(active())).toEqual({
      kind: "transport_hsts_policy", evidenceRef: REF, phase: "before_consent", checkpoint: "initial",
      hostname: "example.org", observedAt: "2026-12-23T10:00:05.000Z", state: "active",
      maxAgeSeconds: 31536000, includeSubDomains: true,
    });
  });

  it("accepts not_observed and not_evaluated only with null policy fields", () => {
    expect(parseTransportHstsPolicyEvidenceV2(notObserved).state).toBe("not_observed");
    expect(parseTransportHstsPolicyEvidenceV2({ ...notObserved, state: "not_evaluated" }).state).toBe("not_evaluated");
  });

  it("rejects an active policy without max-age, with max-age zero or with a non-boolean includeSubDomains", () => {
    expect(() => parseTransportHstsPolicyEvidenceV2(active({ maxAgeSeconds: null }))).toThrow();
    expect(() => parseTransportHstsPolicyEvidenceV2(active({ maxAgeSeconds: 0 }))).toThrow();
    expect(() => parseTransportHstsPolicyEvidenceV2(active({ includeSubDomains: null }))).toThrow();
  });

  it("rejects policy fields on not_observed and not_evaluated", () => {
    expect(() => parseTransportHstsPolicyEvidenceV2({ ...notObserved, maxAgeSeconds: 600 })).toThrow();
    expect(() => parseTransportHstsPolicyEvidenceV2({ ...notObserved, includeSubDomains: false })).toThrow();
  });

  it("rejects an unknown state, an extra field, a missing field and a non-UUID reference", () => {
    expect(() => parseTransportHstsPolicyEvidenceV2(active({ state: "maybe" }))).toThrow();
    expect(() => parseTransportHstsPolicyEvidenceV2(active({ header: "max-age=1" }))).toThrow();
    const missing = active();
    delete missing.checkpoint;
    expect(() => parseTransportHstsPolicyEvidenceV2(missing)).toThrow();
    expect(() => parseTransportHstsPolicyEvidenceV2(active({ evidenceRef: "not-a-uuid" }))).toThrow();
  });
});

describe("public audit published report evidence v1: transport_hsts_policy", () => {
  const publishedRow = {
    evidenceRef: REF,
    type: "transport_hsts_policy",
    phase: "before_consent",
    observedAt: "2026-12-23T10:00:05.000Z",
    hostname: "example.org",
    state: "active",
    maxAgeSeconds: 31536000,
    includeSubDomains: true,
  };

  it("publishes the row with exactly its allowed fields", () => {
    const result = parsePublicAuditPublishedEvidenceV1({
      evidence: [publishedRow], dataFlows: [], recipientObservationStatus: "unknown", sourceRefs: [],
    });
    expect(result.evidence).toEqual([publishedRow]);
  });

  it("rejects a row outside before_consent, an extra field and an inconsistent state", () => {
    const parse = (row: Record<string, unknown>) => parsePublicAuditPublishedEvidenceV1({
      evidence: [row], dataFlows: [], recipientObservationStatus: "unknown", sourceRefs: [],
    });
    expect(() => parse({ ...publishedRow, phase: "rejected" })).toThrow("public_audit_published_evidence_invalid");
    expect(() => parse({ ...publishedRow, header: "x" })).toThrow("public_audit_published_evidence_invalid");
    expect(() => parse({ ...publishedRow, state: "not_observed" })).toThrow("public_audit_published_evidence_invalid");
  });
});
