import { describe, expect, it } from "vitest";
import type {
  PublicAuditCaptureDeterministicFactsV2,
  PublicAuditDeterministicMeasurementsV1,
} from "@desarrolloseguro/core";
import { projectPublicAuditPublishedEvidenceV2 } from "./public-audit-published-evidence-projector-v2.js";
import { createPublicAuditDeterministicEvidenceRefV2 } from "./public-audit-deterministic-measurements-projector-v2.js";

const AT = "2026-12-11T10:00:00.000Z";
const REFS = {
  http: evidenceRef("http"), dns: evidenceRef("dns"), tls: evidenceRef("tls"), headers: evidenceRef("headers"),
};

describe("public audit published evidence projector V2", () => {
  it("projects correlated DNS, TLS, HTTP and headers into public allowlisted evidence", () => {
    const { facts, measurements } = input();

    const result = projectPublicAuditPublishedEvidenceV2(facts, measurements);

    expect(result.evidence).toEqual(expect.arrayContaining([
      expect.objectContaining({ evidenceRef: REFS.http, type: "network",
        hostname: "example.org", method: "POST", resourceType: "document", statusCode: 404,
        dataCategory: "network_metadata" }),
      expect.objectContaining({ evidenceRef: REFS.dns, type: "dns",
        hostname: "example.org", aRecordCount: 1, addressClass: "all_public" }),
      expect.objectContaining({ evidenceRef: REFS.tls, type: "tls",
        hostname: "example.org", certificate: "valid", hostnameMatch: "match" }),
      expect.objectContaining({ evidenceRef: REFS.headers, type: "headers",
        hostname: "example.org", hsts: true, csp: true }),
    ]));
    expect(result).toMatchObject({ dataFlows: [], recipientObservationStatus: "unknown" });
    expect(JSON.stringify(result)).not.toMatch(/\/private\/path|query-secret|cookie-secret|payload-secret/iu);
  });

  it("rejects a measurement without exactly one correlated capture fact", () => {
    const { facts, measurements } = input();
    (measurements.evidence as unknown as Array<Record<string, unknown>>)[0] = {
      ...measurements.evidence[0], hostname: "other.example.org",
    };

    expect(() => projectPublicAuditPublishedEvidenceV2(facts, measurements))
      .toThrow("public_audit_published_evidence_projector_v2_invalid");
  });
});

function input(): { facts: PublicAuditCaptureDeterministicFactsV2; measurements: PublicAuditDeterministicMeasurementsV1 } {
  const event = {
    branch: "reject", sequence: 1, documentSequence: 1, connectionSequence: 1,
    phaseAtStart: "before_consent", checkpoint: "initial", responsePhase: "before_consent",
    hostname: "example.org", scheme: "https", method: "POST", resourceType: "document",
    isMainDocument: true, outcome: "completed", statusCode: 404, redirect: null,
    securityHeaders: { hsts: true, nosniff: true, frameProtection: false, referrerPolicy: true, csp: true }, observedAt: AT,
  };
  const facts = {
    contractVersion: 2, analysisId: "123e4567-e89b-42d3-a456-426614174220",
    runId: "123e4567-e89b-42d3-a456-426614174221", requestId: "123e4567-e89b-42d3-a456-426614174222",
    requestedHostname: "example.org", captureComplete: true, captureCauseCode: null,
    branches: [
      { branch: "reject", phases: [{ phase: "before_consent", events: [event],
        dnsResolutions: [{ branch: "reject", sequence: 1, checkpoint: "initial", hostname: "example.org",
          status: "resolved", aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public",
          authorization: "authorized", observedAt: AT }],
        tlsConnections: [{ branch: "reject", connectionSequence: 1, hostname: "example.org",
          observedPhase: "before_consent", checkpoint: "initial", protocol: "TLSv1.3", certificate: "valid",
          hostnameMatch: "match", observedAt: AT }],
        cookies: [], webStorage: [], thirdPartyRequests: [],
      }] },
      { branch: "accept_withdraw", phases: [] },
    ],
  } as unknown as PublicAuditCaptureDeterministicFactsV2;
  const measurements = {
    policyVersion: "public-audit-deterministic-measurements-v1",
    requestId: facts.requestId,
    observations: [],
    evidence: [
      { evidenceRef: REFS.http, kind: "http", phase: "before_consent", observedAt: AT,
        branch: "reject", checkpoint: "initial", hostname: "example.org", documentSequence: 1, requestSequence: 1,
        scheme: "https", resourceType: "document", responseOutcome: "completed", statusCode: 404,
        transition: "initial", redirectSourceSequence: null, toHostname: null, toScheme: null, initiator: null },
      { evidenceRef: REFS.dns, kind: "dns", phase: "before_consent", observedAt: AT,
        branch: "reject", checkpoint: "initial", hostname: "example.org", status: "resolved", aRecordCount: 1,
        aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized" },
      { evidenceRef: REFS.tls, kind: "tls", phase: "before_consent", observedAt: AT,
        branch: "reject", checkpoint: "initial", hostname: "example.org", protocol: "TLSv1.3", certificate: "valid",
        hostnameMatch: "match" },
      { evidenceRef: REFS.headers, kind: "headers", phase: "before_consent", observedAt: AT,
        branch: "reject", checkpoint: "initial", hostname: "example.org", requestSequence: 1, statusCode: 404,
        hsts: true, nosniff: true, frameProtection: false, referrerPolicy: true, csp: true },
    ],
  } as unknown as PublicAuditDeterministicMeasurementsV1;
  return { facts, measurements };
}

function evidenceRef(kind: "http" | "headers" | "dns" | "tls"): string {
  return createPublicAuditDeterministicEvidenceRefV2({
    kind, branch: "reject", phase: "before_consent", checkpoint: "initial", sequence: 1,
  });
}
