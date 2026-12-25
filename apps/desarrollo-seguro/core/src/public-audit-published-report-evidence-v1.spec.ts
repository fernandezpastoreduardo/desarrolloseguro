import { describe, expect, it } from "vitest";
import { parsePublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";

const OBSERVED_AT = "2026-12-11T10:00:00.000Z";
const COOKIE_REF = "c0000000-0000-4000-8000-000000000001";
const STORAGE_REF = "c0000000-0000-4000-8000-000000000002";
const THIRD_PARTY_REF = "c0000000-0000-4000-8000-000000000003";

describe("public audit published report evidence v1: browser before-choice types", () => {
  it("publishes cookie, web storage and third-party rows with exactly their allowed fields", () => {
    const result = parsePublicAuditPublishedEvidenceV1({
      evidence: [cookieRow(), storageRow(), thirdPartyRow()],
      dataFlows: [],
      recipientObservationStatus: "unknown",
      sourceRefs: [],
    });
    expect(result.evidence.map(({ type }) => type)).toEqual(["cookie", "web_storage", "third_party_request"]);
    expect(result.evidence[0]).toEqual(cookieRow());
  });

  it("keeps the documented endpoint of a request and rejects any other value", () => {
    const parse = (row: unknown) => parsePublicAuditPublishedEvidenceV1({
      evidence: [row], dataFlows: [], recipientObservationStatus: "unknown", sourceRefs: [],
    });
    expect(parse({ ...thirdPartyRow(), documentedEndpoint: "clarity_collect" }).evidence[0])
      .toMatchObject({ documentedEndpoint: "clarity_collect" });
    expect(parse(thirdPartyRow()).evidence[0]).not.toHaveProperty("documentedEndpoint");
    expect(() => parse({ ...thirdPartyRow(), documentedEndpoint: "/collect?uid=1" })).toThrow();
  });

  it("keeps the attempted categories only as a closed list on the documented endpoint", () => {
    const parse = (row: unknown) => parsePublicAuditPublishedEvidenceV1({
      evidence: [row], dataFlows: [], recipientObservationStatus: "unknown", sourceRefs: [],
    });
    const upload = { ...thirdPartyRow(), documentedEndpoint: "clarity_collect", attemptedCategories: ["page_url"] };
    expect(parse(upload).evidence[0]).toMatchObject({ attemptedCategories: ["page_url"] });
    expect(() => parse({ ...upload, attemptedCategories: ["https://example.es/"] })).toThrow();
    expect(() => parse({ ...upload, attemptedCategories: ["page_url", "page_url"] })).toThrow();
    expect(() => parse({ ...thirdPartyRow(), attemptedCategories: ["page_url"] })).toThrow();
  });

  it("publishes cookie and storage names but never the catalog version of a recognition", () => {
    const result = parsePublicAuditPublishedEvidenceV1({
      evidence: [cookieRow(), storageRow(), thirdPartyRow()],
      dataFlows: [],
      recipientObservationStatus: "unknown",
      sourceRefs: [],
    });
    expect(result.evidence[0]).toMatchObject({ name: "session_pref", recognition: CURATED_PUBLISHED });
    expect(result.evidence[1]).toMatchObject({ keyName: "clave no reconocida #1", recognition: null });
    expect(result.evidence[2]).toMatchObject({ recognition: SEED_PUBLISHED });
    expect(JSON.stringify(result.evidence)).not.toContain("catalogVersion");
  });

  it("publishes the real name of a recognized storage key and only a label for an unrecognized one", () => {
    const recognized = { ...storageRow(), keyName: "hjSession", recognition: CURATED_PUBLISHED };
    const result = parsePublicAuditPublishedEvidenceV1({
      evidence: [recognized], dataFlows: [], recipientObservationStatus: "unknown", sourceRefs: [],
    });
    expect(result.evidence[0]).toMatchObject({ type: "web_storage", keyName: "hjSession", recognition: CURATED_PUBLISHED });
  });

  it.each([
    { evidence: [{ ...cookieRow(), recognition: { ...CURATED_PUBLISHED, catalogVersion: "2026.12.01" } }] },
    { evidence: [{ ...cookieRow(), recognition: { ...CURATED_PUBLISHED, providerId: null } }] },
    { evidence: [{ ...thirdPartyRow(), recognition: { ...SEED_PUBLISHED, providerId: "x" } }] },
    { evidence: [{ ...thirdPartyRow(), recognition: { ...SEED_PUBLISHED, category: "analytics" } }] },
    { evidence: [{ ...cookieRow(), name: "session pref" }] },
    { evidence: [{ ...cookieRow(), name: "x".repeat(129) }] },
    { evidence: [{ ...cookieRow(), name: undefined }] },
    { evidence: [{ ...storageRow(), keyName: " theme" }] },
    { evidence: [{ ...storageRow(), keyName: "x".repeat(129) }] },
    { evidence: [{ ...storageRow(), keyName: undefined }] },
    { evidence: [{ ...storageRow(), keyName: "theme" }] },
    { evidence: [{ ...storageRow(), keyName: "clave no reconocida #0" }] },
    { evidence: [{ ...storageRow(), keyName: "clave no reconocida #01" }] },
    { evidence: [{ ...storageRow(), recognition: SEED_PUBLISHED, keyName: "_seed_track" }] },
  ])("rejects incoherent recognitions and unsafe names: %o", ({ evidence }) => {
    expect(() => parsePublicAuditPublishedEvidenceV1({
      evidence, dataFlows: [], recipientObservationStatus: "unknown", sourceRefs: [],
    })).toThrow("public_audit_published_evidence_invalid");
  });

  it.each([
    { evidence: [{ ...cookieRow(), value: "abc" }] },
    { evidence: [{ ...storageRow(), value: "token" }] },
    { evidence: [{ ...thirdPartyRow(), url: "https://cdn.example.net/?id=1" }] },
    { evidence: [{ ...cookieRow(), sameSite: "Lax" }] },
    { evidence: [{ ...cookieRow(), setBy: "network" }] },
    { evidence: [{ ...storageRow(), storageKind: "cookie" }] },
    { evidence: [{ ...thirdPartyRow(), statusCode: 99 }] },
    { evidence: [{ ...thirdPartyRow(), outcome: "pending-ish" }] },
    { evidence: [{ ...thirdPartyRow(), hostname: "https://cdn.example.net" }] },
  ])("rejects extra fields, values, or out-of-range enumerations: %o", ({ evidence }) => {
    expect(() => parsePublicAuditPublishedEvidenceV1({
      evidence, dataFlows: [], recipientObservationStatus: "unknown", sourceRefs: [],
    })).toThrow("public_audit_published_evidence_invalid");
  });

  it("classifies cookie and storage flows as unknown and third-party requests as network metadata", () => {
    const flow = (ref: string, dataCategory: string, destinationHostname: string) => ({
      phase: "before_consent", dataCategory, destinationHostname, evidenceRefs: [ref], certainty: "confirmed", recipient: {},
    });

    expect(parsePublicAuditPublishedEvidenceV1({
      evidence: [cookieRow(), storageRow(), thirdPartyRow()],
      dataFlows: [
        flow(COOKIE_REF, "unknown", "example.org"),
        flow(THIRD_PARTY_REF, "network_metadata", "cdn.example.net"),
      ],
      recipientObservationStatus: "observed",
      sourceRefs: [],
    }).dataFlows).toHaveLength(2);

    expect(() => parsePublicAuditPublishedEvidenceV1({
      evidence: [cookieRow()],
      dataFlows: [flow(COOKIE_REF, "cookie_identifier", "example.org")],
      recipientObservationStatus: "observed",
      sourceRefs: [],
    })).toThrow("public_audit_published_evidence_invalid");

    expect(() => parsePublicAuditPublishedEvidenceV1({
      evidence: [thirdPartyRow()],
      dataFlows: [flow(THIRD_PARTY_REF, "unknown", "cdn.example.net")],
      recipientObservationStatus: "observed",
      sourceRefs: [],
    })).toThrow("public_audit_published_evidence_invalid");
  });
});

const CURATED_PUBLISHED = { origin: "curated", providerId: "analytics-provider", category: "analytics" };
const SEED_PUBLISHED = { origin: "seed", providerId: null, category: "unclassified_tracker" };

function cookieRow() {
  return {
    evidenceRef: COOKIE_REF, type: "cookie", phase: "before_consent", observedAt: OBSERVED_AT,
    hostname: "example.org", name: "session_pref", secure: true, httpOnly: false, sameSite: "lax", session: false,
    setBy: "http_response", firstParty: true, recognition: CURATED_PUBLISHED,
  };
}

function storageRow() {
  return {
    evidenceRef: STORAGE_REF, type: "web_storage", phase: "before_consent", observedAt: OBSERVED_AT,
    hostname: "example.org", storageKind: "local_storage", keyName: "clave no reconocida #1", recognition: null,
  };
}

function thirdPartyRow() {
  return {
    evidenceRef: THIRD_PARTY_REF, type: "third_party_request", phase: "before_consent", observedAt: OBSERVED_AT,
    hostname: "cdn.example.net", resourceType: "script", statusCode: 200, outcome: "completed",
    hasIdentifierParam: true, recognition: SEED_PUBLISHED,
  };
}
