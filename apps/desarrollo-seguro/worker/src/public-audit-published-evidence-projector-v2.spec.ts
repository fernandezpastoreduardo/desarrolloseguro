import { describe, expect, it } from "vitest";
import type {
  PublicAuditCaptureDeterministicFactsV2,
  PublicAuditDeterministicMeasurementsV1,
  PublicAuditPublishedEvidenceV1,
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

type StorageEntry = {
  storageKind: "local_storage" | "session_storage" | "indexed_db";
  keyName: string;
  hostname: string;
  recognition: { catalogVersion: string; origin: "curated" | "seed"; providerId: string | null; category: string } | null;
};

const HOTJAR = { catalogVersion: "synthetic-v1", origin: "curated", providerId: "hotjar", category: "heatmap" } as const;

/** Browser rows of the before_consent phase: facts and measurement rows built from the same ordered entries. */
function storageInput(entries: StorageEntry[]): { facts: PublicAuditCaptureDeterministicFactsV2; measurements: PublicAuditDeterministicMeasurementsV1 } {
  const webStorage = entries.map((entry) => ({ ...entry, observedAt: AT }));
  const facts = {
    contractVersion: 2, analysisId: "123e4567-e89b-42d3-a456-426614174220",
    runId: "123e4567-e89b-42d3-a456-426614174221", requestId: "123e4567-e89b-42d3-a456-426614174222",
    requestedHostname: "example.org", captureComplete: true, captureCauseCode: null,
    branches: [
      { branch: "reject", phases: [{ phase: "before_consent", events: [], dnsResolutions: [], tlsConnections: [],
        cookies: [], webStorage, thirdPartyRequests: [] }] },
      { branch: "accept_withdraw", phases: [] },
    ],
  } as unknown as PublicAuditCaptureDeterministicFactsV2;
  const evidence = entries.map((entry, index) => ({
    evidenceRef: createPublicAuditDeterministicEvidenceRefV2({
      kind: "web_storage", branch: "reject", phase: "before_consent", checkpoint: "initial", sequence: index + 1,
    }),
    kind: "web_storage", branch: "reject", phase: "before_consent", checkpoint: "initial", observedAt: AT,
    hostname: entry.hostname, storageKind: entry.storageKind, keyName: entry.keyName, recognition: entry.recognition,
  }));
  const measurements = {
    policyVersion: "public-audit-deterministic-measurements-v1", requestId: facts.requestId, observations: [], evidence,
  } as unknown as PublicAuditDeterministicMeasurementsV1;
  return { facts, measurements };
}

/** Published storage names keyed by `host|real name`; evidence keeps the order of the measurement rows. */
function publishedNames(entries: StorageEntry[]): Map<string, string> {
  const { facts, measurements } = storageInput(entries);
  const rows = storageRows(projectPublicAuditPublishedEvidenceV2(facts, measurements).evidence);
  return new Map(rows.map((row, index) => [`${entries[index]!.hostname}|${entries[index]!.keyName}`, row.keyName]));
}

function storageRows(evidence: PublicAuditPublishedEvidenceV1[]) {
  return evidence.filter((row): row is Extract<PublicAuditPublishedEvidenceV1, { type: "web_storage" }> => row.type === "web_storage");
}

describe("public audit published evidence projector V2: storage key names", () => {
  const ENTRIES: StorageEntry[] = [
    { storageKind: "local_storage", keyName: "consent-state", hostname: "example.org", recognition: null },
    { storageKind: "indexed_db", keyName: "hjSession", hostname: "hotjar.com", recognition: HOTJAR },
    { storageKind: "local_storage", keyName: "carrito", hostname: "example.org", recognition: null },
  ];

  it("publishes the real name of a recognized key and a label for each unrecognized one, never the raw name", () => {
    const { facts, measurements } = storageInput(ENTRIES);

    const result = projectPublicAuditPublishedEvidenceV2(facts, measurements);
    const rows = storageRows(result.evidence);

    expect(rows.map(({ keyName, recognition }) => [keyName, recognition?.providerId ?? null])).toEqual([
      ["clave no reconocida #2", null],
      ["hjSession", "hotjar"],
      ["clave no reconocida #1", null],
    ]);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("consent-state");
    expect(serialized).not.toContain("carrito");
    expect(serialized).not.toContain("catalogVersion");
  });

  it("is deterministic: the label of a key does not depend on the order of the rows", () => {
    expect(publishedNames([...ENTRIES].reverse())).toEqual(publishedNames(ENTRIES));
  });

  it("gives distinct labels to distinct unrecognized keys, including one key seen on another host", () => {
    const entries: StorageEntry[] = [...ENTRIES, { storageKind: "local_storage", keyName: "consent-state", hostname: "shop.example.org", recognition: null }];

    const names = publishedNames(entries);

    expect(names.get("example.org|carrito")).toBe("clave no reconocida #1");
    expect(names.get("example.org|consent-state")).toBe("clave no reconocida #2");
    expect(names.get("shop.example.org|consent-state")).toBe("clave no reconocida #3");
  });

  it("correlates each row by its real name, so a measurement with a different name is rejected", () => {
    const { facts, measurements } = storageInput(ENTRIES);
    (measurements.evidence as unknown as Array<Record<string, unknown>>)[0] = {
      ...measurements.evidence[0], keyName: "otro-nombre",
    };

    expect(() => projectPublicAuditPublishedEvidenceV2(facts, measurements))
      .toThrow("public_audit_published_evidence_projector_v2_invalid");
  });
});
