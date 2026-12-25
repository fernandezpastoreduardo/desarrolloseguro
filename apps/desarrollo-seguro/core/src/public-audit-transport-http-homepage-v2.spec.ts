import { describe, expect, it } from "vitest";
import {
  evaluatePublicAuditHttpsMissingFindingV2,
  parseTransportHttpHomepageEvidenceV2,
  validatePublicAuditHttpsMissingFindingV2,
  type TransportHttpHomepageEvidenceV2,
} from "./public-audit-transport-http-homepage-v2.js";

const FINDING_ID = "33333333-3333-4333-8333-333333333333";
const T = "2026-12-23T10:00:00.000Z";
const fact = (evidenceRef: string, changes: Record<string, unknown> = {}) => ({
  kind: "transport_http_homepage", evidenceRef, hostname: "example.org", phase: "before_consent", checkpoint: "initial",
  observedAt: T, scheme: "http", statusCode: 200, ...changes,
});
const parsed = (evidenceRef: string, changes: Record<string, unknown> = {}): TransportHttpHomepageEvidenceV2 =>
  parseTransportHttpHomepageEvidenceV2(fact(evidenceRef, changes));

describe("parseTransportHttpHomepageEvidenceV2", () => {
  it("accepts a canonical http homepage fact", () => {
    expect(parseTransportHttpHomepageEvidenceV2(fact("a"))).toEqual(fact("a"));
  });

  it.each([
    ["an extra key", { extra: true }],
    ["a https scheme", { scheme: "https" }],
    ["a wrong kind", { kind: "http" }],
    ["a non-canonical hostname", { hostname: "Example.org" }],
    ["a status outside 100-599", { statusCode: 600 }],
    ["a non-integer status", { statusCode: 200.5 }],
    ["a measurement after a consent action", { phase: "rejected" }],
    ["a non-canonical timestamp", { observedAt: "2026-12-23T10:00:00Z" }],
    ["an empty evidence reference", { evidenceRef: "" }],
  ])("rejects %s", (_name, changes) => {
    expect(() => parseTransportHttpHomepageEvidenceV2(fact("a", changes))).toThrow("public_audit_transport_http_homepage_evidence_invalid");
  });

  it("accepts the redirect mark only on a 3xx answer", () => {
    expect(parseTransportHttpHomepageEvidenceV2(fact("a", { statusCode: 301, redirectsToHttps: true })))
      .toEqual(fact("a", { statusCode: 301, redirectsToHttps: true }));
    for (const changes of [{ redirectsToHttps: true }, { statusCode: 301, redirectsToHttps: false }, { statusCode: 404, redirectsToHttps: true }]) {
      expect(() => parseTransportHttpHomepageEvidenceV2(fact("a", changes))).toThrow("public_audit_transport_http_homepage_evidence_invalid");
    }
  });

  it("a redirect row never proves plain-http content (no finding)", () => {
    expect(evaluatePublicAuditHttpsMissingFindingV2([parsed("a", { statusCode: 301, redirectsToHttps: true })], FINDING_ID)).toBeNull();
  });

  it("rejects a missing field instead of defaulting it", () => {
    const rest: Record<string, unknown> = { ...fact("a") };
    delete rest.statusCode;
    expect(() => parseTransportHttpHomepageEvidenceV2(rest)).toThrow();
  });
});

describe("evaluatePublicAuditHttpsMissingFindingV2", () => {
  it("credits one confirmed grave technical finding when HTTP serves a 2xx without redirect", () => {
    expect(evaluatePublicAuditHttpsMissingFindingV2([parsed("a"), parsed("b", { statusCode: 204 })], FINDING_ID)).toEqual({
      findingId: FINDING_ID, findingCode: "https_redirect_missing", classification: "technical",
      phase: "before_consent", status: "accredited", severity: "grave", certainty: "confirmed",
      evidenceRefs: ["a", "b"], sourceRefs: [], legalBasisRefs: [],
    });
  });

  it.each([
    ["a redirect (its destination is not followed)", { statusCode: 301 }],
    ["a 4xx answer", { statusCode: 404 }],
    ["a 5xx answer", { statusCode: 503 }],
    ["an informational status", { statusCode: 101 }],
  ])("credits nothing for %s", (_name, changes) => {
    expect(evaluatePublicAuditHttpsMissingFindingV2([parsed("a", changes)], FINDING_ID)).toBeNull();
  });

  it("credits nothing without facts", () => {
    expect(evaluatePublicAuditHttpsMissingFindingV2([], FINDING_ID)).toBeNull();
  });
});

describe("validatePublicAuditHttpsMissingFindingV2", () => {
  const facts = [fact("a")];
  const finding = evaluatePublicAuditHttpsMissingFindingV2([parsed("a")], FINDING_ID);

  it("accepts the finding that the measured facts prove", () => {
    expect(validatePublicAuditHttpsMissingFindingV2(finding, facts)).toBe(true);
  });

  it.each([
    ["a changed severity", (f: Record<string, unknown>) => ({ ...f, severity: "moderate" })],
    ["a legal basis added", (f: Record<string, unknown>) => ({ ...f, legalBasisRefs: ["x"] })],
    ["a removed evidence reference", (f: Record<string, unknown>) => ({ ...f, evidenceRefs: [] })],
    ["an extra field", (f: Record<string, unknown>) => ({ ...f, note: "x" })],
    ["a changed code", (f: Record<string, unknown>) => ({ ...f, findingCode: "http_server_error" })],
  ])("rejects %s", (_name, alter) => {
    expect(validatePublicAuditHttpsMissingFindingV2(alter(finding as unknown as Record<string, unknown>), facts)).toBe(false);
  });

  it("rejects a finding whose facts are invalid or absent", () => {
    expect(validatePublicAuditHttpsMissingFindingV2(finding, [fact("a", { scheme: "https" })])).toBe(false);
    expect(validatePublicAuditHttpsMissingFindingV2(finding, [])).toBe(false);
  });

  it("rejects a finding when the facts do not prove one", () => {
    expect(validatePublicAuditHttpsMissingFindingV2(finding, [fact("a", { statusCode: 404 })])).toBe(false);
  });
});
