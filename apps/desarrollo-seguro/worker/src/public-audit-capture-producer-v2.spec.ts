import { describe, expect, it } from "vitest";
import { producePublicAuditCaptureCheckpointV2, type PublicAuditCaptureProducerSnapshotV2 } from "./public-audit-capture-producer-v2.js";

const IDENTITY = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  requestedHostname: "example.org",
};
const OBSERVED_AT = "2026-12-11T10:00:00.000Z";
const ATTRIBUTION = { branch: "reject", phase: "before_consent", checkpoint: "initial" } as const;

describe("public audit capture producer v2", () => {
  it("projects correlated allowlisted observations and reserves before allocating", () => {
    const snapshot = completeSnapshot();
    const calls: string[] = [];
    const result = producePublicAuditCaptureCheckpointV2(snapshot, {
      reserve: (bytes) => { expect(bytes).toBeGreaterThan(0); expect(bytes).toBeLessThanOrEqual(512 * 1024); calls.push("reserve"); },
      allocate: (factory) => { calls.push("allocate"); return factory(); },
    });

    expect(result).toMatchObject({
      ...IDENTITY, contractVersion: 2, ...ATTRIBUTION,
      deterministic: {
        checkpoint: { status: "complete", observedAt: OBSERVED_AT },
        events: [{ branch: "reject", sequence: 1, checkpoint: "initial", observedAt: OBSERVED_AT,
          hostname: "example.org", securityHeaders: { hsts: true, nosniff: false } }],
        dnsResolutions: [{ sequence: 1, hostname: "example.org", aRecordCount: 1, aaaaRecordCount: 1 }],
        tlsConnections: [{ connectionSequence: 1, hostname: "example.org", certificate: "valid" }],
      },
      navigation: {
        coverage: { branch: "reject", phase: "before_consent", checkpoint: "initial", status: "complete" },
        events: [{ kind: "requested_document", sequence: 1, fromHostname: "example.org", statusCode: 200 }],
      },
    });
    expect(calls.at(-1)).toBe("allocate");
    expect(calls.slice(0, -1)).toContain("reserve");
    const serialized = JSON.stringify(result);
    for (const secret of ["path-secret", "query-secret", "cookie-secret", "raw-ip", "request-id-secret", "payload-secret"]) {
      expect(serialized).not.toContain(secret);
    }
    expect(Object.keys(result)).toEqual([
      "analysisId", "runId", "requestId", "requestedHostname", "contractVersion", "branch", "phase", "checkpoint", "deterministic", "navigation",
    ]);
  });

  it("marks DNS incomplete when the resolver did not observe AAAA", () => {
    const snapshot = completeSnapshot();
    snapshot.dns.aaaaObserved = false;
    snapshot.dns.coverage = { status: "incomplete", causeCode: "dns_metadata_unavailable" };
    snapshot.dns.facts = [];
    const result = producePublicAuditCaptureCheckpointV2(snapshot, dependencies());
    expect(result.deterministic.checkpoint).toMatchObject({
      status: "incomplete", sourceCauses: { dns: "dns_metadata_unavailable" },
    });
  });

  it("does not claim complete network or header coverage without a main document response", () => {
    const snapshot = completeSnapshot();
    snapshot.network.events = [];
    const result = producePublicAuditCaptureCheckpointV2(snapshot, dependencies());
    expect(result.deterministic.checkpoint).toMatchObject({
      status: "incomplete",
      sourceCauses: { network: "http_metadata_unavailable", headers: "headers_metadata_unavailable" },
    });
  });

  it("does not claim complete DNS or TLS coverage when no resolver or socket facts exist", () => {
    const snapshot = completeSnapshot();
    snapshot.dns.facts = [];
    snapshot.tls.facts = [];
    const result = producePublicAuditCaptureCheckpointV2(snapshot, dependencies());
    expect(result.deterministic.checkpoint).toMatchObject({
      status: "incomplete",
      sourceCauses: { dns: "dns_metadata_unavailable", tls: "tls_metadata_unavailable" },
    });
  });

  it("rejects unexpected fields before they can cross the output boundary", () => {
    const snapshot = completeSnapshot();
    (snapshot.network.events[0] as Record<string, unknown>).secret = "cookie-secret";
    expect(() => producePublicAuditCaptureCheckpointV2(snapshot, dependencies()))
      .toThrow("public_audit_capture_producer_v2_invalid");
  });

  it("rejects mismatched identity or attribution in navigation facts", () => {
    const snapshot = completeSnapshot();
    (snapshot.navigationFacts as { requestId: string }).requestId = IDENTITY.analysisId;
    expect(() => producePublicAuditCaptureCheckpointV2(snapshot, dependencies()))
      .toThrow("public_audit_capture_producer_v2_invalid");
  });

  it("does not allocate when shared budget reservation fails", () => {
    let allocated = false;
    expect(() => producePublicAuditCaptureCheckpointV2(completeSnapshot(), {
      reserve: () => { throw new Error("capture_budget_exceeded"); },
      allocate: (factory) => { allocated = true; return factory(); },
    })).toThrow("capture_budget_exceeded");
    expect(allocated).toBe(false);
  });
});

function dependencies() {
  return { reserve: () => undefined, allocate: <T>(factory: () => T): T => factory() };
}

function completeSnapshot(): PublicAuditCaptureProducerSnapshotV2 {
  return {
    ...IDENTITY, ...ATTRIBUTION, observedAt: OBSERVED_AT,
    network: {
      coverage: { status: "complete", causeCode: null },
      events: [{
        sequence: 1,
        hostname: "example.org", scheme: "https", method: "GET", resourceType: "document", isMainDocument: true,
        outcome: "completed", statusCode: 200, responsePhase: "before_consent", documentSequence: 1,
        connectionSequence: 1, redirect: null,
        securityHeaders: { hsts: true, nosniff: false, frameProtection: false, referrerPolicy: true, csp: true },
      }],
    },
    dns: {
      coverage: { status: "complete", causeCode: null }, aaaaObserved: true,
      facts: [{ sequence: 1, hostname: "example.org", status: "resolved", aRecordCount: 1, aaaaRecordCount: 1,
        addressClass: "all_public", authorization: "authorized" }],
    },
    tls: {
      coverage: { status: "complete", causeCode: null },
      facts: [{ connectionSequence: 1, hostname: "example.org", protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" }],
    },
    headers: { status: "complete", causeCode: null },
    navigationFacts: {
      contractVersion: 2, ...IDENTITY,
      coverage: [{ ...ATTRIBUTION, status: "complete", causeCode: null }],
      events: [{
        ...ATTRIBUTION, sequence: 1, kind: "requested_document", observedAt: OBSERVED_AT,
        responseObservedAt: OBSERVED_AT, destinationStatusCode: null, destinationObservedAt: null,
        fromHostname: "example.org", fromScheme: "https", toHostname: null, toScheme: null,
        statusCode: 200, initiatorType: null, sourceSequence: null, destinationSequence: null,
      }],
    },
  };
}
