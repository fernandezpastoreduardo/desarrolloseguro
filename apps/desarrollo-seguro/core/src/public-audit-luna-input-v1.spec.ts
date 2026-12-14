import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V1 } from "./public-audit-source-catalog-v1.js";
import { buildPublicAuditLunaInputV1 } from "./public-audit-luna-input-v1.js";

const validRun = () => ({
  policyVersion: "public-audit-run-v1",
  runId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  finalHostname: "example.org",
  profileVersion: "public-profile-1",
  deterministicRulesVersion: "rules-1",
  lunaModelVersion: "luna-production-1",
  startedAt: "2026-12-09T10:00:00.000Z",
  completedAt: "2026-12-09T10:02:00.000Z",
  status: "incomplete",
  redirectChain: [],
  stages: [
    { stage: "target_resolution", state: "complete" },
    { stage: "navigation", state: "complete" },
    { stage: "capture", state: "complete" },
    { stage: "consent", state: "complete" },
    { stage: "deterministic_checks", state: "complete" },
    { stage: "luna_analysis", state: "complete" },
    { stage: "persistence", state: "complete" },
  ],
  consentStates: {
    before_consent: "observed",
    rejected: "observed",
    accepted: "observed",
    withdrawn: "unavailable",
  },
  sources: [{ sourceRef: "eu-gdpr", version: "eu-gdpr-v1" }],
  observations: [{
    controlId: "DS-HDR-01",
    phase: "before_consent",
    observedAt: "2026-12-09T10:00:10.000Z",
    outcome: "fail",
    severity: "moderate",
    certainty: "confirmed",
    summaryCode: "header_missing",
    evidenceRefs: ["evidence:headers-01"],
    sourceRefs: ["eu-gdpr"],
  }],
  coverage: {
    observedControlIds: ["DS-HDR-01"],
    unobserved: [{ controlId: "DS-DNS-01", stage: "deterministic_checks", causeCode: "resolver_timeout" }],
    essentialObservationStatus: "incomplete",
  },
});

describe("public audit Luna input v1", () => {
  it("projects deterministic observations, consent, coverage, and only bound source metadata", () => {
    const projection = buildPublicAuditLunaInputV1(validRun(), PUBLIC_AUDIT_SOURCES_V1);

    expect(projection).toMatchObject({
      policyVersion: "public-audit-luna-input-v1",
      run: {
        runId: "123e4567-e89b-42d3-a456-426614174000",
        hostname: "example.org",
        consentStates: { before_consent: "observed", withdrawn: "unavailable" },
        observations: [{ controlId: "DS-HDR-01", evidenceRefs: ["evidence:headers-01"] }],
        coverage: { essentialObservationStatus: "incomplete" },
      },
      sources: [{ sourceRef: "eu-gdpr", version: "eu-gdpr-v1", jurisdiction: "EU" }],
    });
    expect(projection.sources).toHaveLength(1);
    expect(Object.keys(projection.sources[0] ?? {}).sort()).toEqual([
      "issuer", "jurisdiction", "kind", "language", "license", "retrievedAt", "revision",
      "reviewedAt", "sourceRef", "title", "url", "version",
    ].sort());
  });

  it("does not project arbitrary producer fields or payload data", () => {
    const projection = buildPublicAuditLunaInputV1(validRun(), PUBLIC_AUDIT_SOURCES_V1);
    const serialized = JSON.stringify(projection);

    expect(Object.keys(projection).sort()).toEqual(["policyVersion", "run", "sources"]);
    expect(serialized).not.toMatch(/cookieValue|payload|password|authorization|set-cookie|storagePath|remoteAddress/iu);
    expect(serialized).not.toContain("raw response body");
    expect(projection.run).not.toHaveProperty("lunaModelVersion");
    expect(projection.run).not.toHaveProperty("stages");
  });

  it("rejects malformed, extended, orphaned, or version-mismatched run inputs", () => {
    expect(() => buildPublicAuditLunaInputV1({ ...validRun(), rawBody: "secret" }, PUBLIC_AUDIT_SOURCES_V1))
      .toThrow("public_audit_luna_input_invalid");
    const wrongVersion = validRun();
    wrongVersion.sources[0] = { sourceRef: "eu-gdpr", version: "eu-gdpr-v2" };
    expect(() => buildPublicAuditLunaInputV1(wrongVersion, PUBLIC_AUDIT_SOURCES_V1))
      .toThrow("public_audit_luna_input_invalid");
    const orphaned = validRun();
    orphaned.sources[0] = { sourceRef: "unknown-source", version: "unknown-source-v1" };
    orphaned.observations[0]!.sourceRefs = ["unknown-source"];
    expect(() => buildPublicAuditLunaInputV1(orphaned, PUBLIC_AUDIT_SOURCES_V1))
      .toThrow("public_audit_luna_input_invalid");
  });
});
