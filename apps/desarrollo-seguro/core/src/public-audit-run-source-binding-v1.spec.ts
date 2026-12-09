import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V1 } from "./public-audit-source-catalog-v1.js";
import { parsePublicAuditRunWithSourcesV1 } from "./public-audit-run-source-binding-v1.js";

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
  status: "complete",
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
    controlId: "DS-PRIV-05",
    phase: "before_consent",
    observedAt: "2026-12-09T10:00:10.000Z",
    outcome: "fail",
    severity: "grave",
    certainty: "confirmed",
    summaryCode: "cookie_before_consent",
    evidenceRefs: ["evidence:browser-01"],
    sourceRefs: ["eu-gdpr"],
  }],
  coverage: {
    observedControlIds: ["DS-PRIV-05"],
    unobserved: [{ controlId: "DS-PRIV-06", stage: "capture", causeCode: "browser_timeout" }],
    essentialObservationStatus: "complete",
  },
});

const validFinding = () => ({
  findingId: "7d4be4d9-95d8-4fdb-8640-18e9f4d72a75",
  findingCode: "legal_cookie_before_consent",
  classification: "legal",
  phase: "before_consent",
  status: "accredited",
  severity: "grave",
  certainty: "confirmed",
  evidenceRefs: ["evidence:browser-01"],
  sourceRefs: ["eu-gdpr"],
  legalBasisRefs: ["eu-gdpr"],
});

describe("public audit run source binding v1", () => {
  it("returns a parsed run, its exact ordered sources, and findings bounded to that run", () => {
    const result = parsePublicAuditRunWithSourcesV1(
      validRun(), [validFinding()], PUBLIC_AUDIT_SOURCES_V1,
    );

    expect(result.run.sources).toEqual([{ sourceRef: "eu-gdpr", version: "eu-gdpr-v1" }]);
    expect(result.sources.map(({ sourceRef, version }) => ({ sourceRef, version })))
      .toEqual([{ sourceRef: "eu-gdpr", version: "eu-gdpr-v1" }]);
    expect(result.findings).toMatchObject([{ legalBasisRefs: ["eu-gdpr"] }]);
  });

  it("rejects orphaned or version-mismatched sources", () => {
    const orphaned = validRun();
    orphaned.sources[0] = { sourceRef: "unknown-source", version: "unknown-source-v1" };
    orphaned.observations[0]!.sourceRefs = ["unknown-source"];
    expect(() => parsePublicAuditRunWithSourcesV1(
      orphaned, [validFinding()], PUBLIC_AUDIT_SOURCES_V1,
    )).toThrow();

    const mismatched = validRun();
    mismatched.sources[0] = { sourceRef: "eu-gdpr", version: "eu-gdpr-v2" };
    expect(() => parsePublicAuditRunWithSourcesV1(
      mismatched, [validFinding()], PUBLIC_AUDIT_SOURCES_V1,
    )).toThrow();
  });

  it("rejects finding sources, legal bases, and evidence outside the bound run", () => {
    expect(() => parsePublicAuditRunWithSourcesV1(
      validRun(), [{ ...validFinding(), sourceRefs: ["es-lopdgdd"], legalBasisRefs: ["es-lopdgdd"] }],
      PUBLIC_AUDIT_SOURCES_V1,
    )).toThrow();
    expect(() => parsePublicAuditRunWithSourcesV1(
      validRun(), [{ ...validFinding(), legalBasisRefs: ["es-lopdgdd"] }], PUBLIC_AUDIT_SOURCES_V1,
    )).toThrow();
    expect(() => parsePublicAuditRunWithSourcesV1(
      validRun(), [{ ...validFinding(), evidenceRefs: ["evidence:not-observed"] }],
      PUBLIC_AUDIT_SOURCES_V1,
    )).toThrow();
  });
});
