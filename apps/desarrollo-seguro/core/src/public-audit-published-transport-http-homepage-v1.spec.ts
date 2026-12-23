import { describe, expect, it } from "vitest";
import { parsePublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";

const EVIDENCE_REF = "d0000000-0000-4000-8000-000000000001";

function transportRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    evidenceRef: EVIDENCE_REF,
    type: "transport_http_homepage",
    phase: "before_consent",
    observedAt: "2026-12-23T10:00:00.000Z",
    hostname: "example.org",
    scheme: "http",
    statusCode: 200,
    ...overrides,
  };
}

function parse(row: Record<string, unknown>) {
  return parsePublicAuditPublishedEvidenceV1({
    evidence: [row],
    dataFlows: [],
    recipientObservationStatus: "unknown",
    sourceRefs: [],
  });
}

describe("public audit published report evidence v1: transport_http_homepage", () => {
  it("publishes the plain-http homepage row with exactly its allowed fields", () => {
    const result = parse(transportRow());
    expect(result.evidence).toEqual([transportRow()]);
  });

  it("rejects a row outside before_consent", () => {
    expect(() => parse(transportRow({ phase: "rejected" }))).toThrow("public_audit_published_evidence_invalid");
  });

  it("rejects any scheme other than http", () => {
    expect(() => parse(transportRow({ scheme: "https" }))).toThrow("public_audit_published_evidence_invalid");
  });

  it("rejects an extra field, so no body or header value can be published", () => {
    expect(() => parse(transportRow({ body: "<html>" }))).toThrow("public_audit_published_evidence_invalid");
  });

  it("rejects a status code outside the HTTP range", () => {
    expect(() => parse(transportRow({ statusCode: 99 }))).toThrow("public_audit_published_evidence_invalid");
  });

  it("rejects a hostname that is not canonical", () => {
    expect(() => parse(transportRow({ hostname: "Example.org" }))).toThrow("public_audit_published_evidence_invalid");
  });
});
