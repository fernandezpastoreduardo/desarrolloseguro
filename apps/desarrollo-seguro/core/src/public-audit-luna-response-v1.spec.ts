import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V1 } from "./public-audit-source-catalog-v1.js";
import { parsePublicAuditLunaResponseV1 } from "./public-audit-luna-response-v1.js";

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
    essentialObservationStatus: "complete",
  },
});

const response = (toolRequest: unknown) => ({
  policyVersion: "public-audit-luna-response-v1",
  findings: [],
  toolRequest,
});

describe("public audit Luna response v1", () => {
  it("accepts no further action or one allowed deterministic recheck for an observed host", () => {
    expect(parsePublicAuditLunaResponseV1(response(null), validRun(), PUBLIC_AUDIT_SOURCES_V1))
      .toMatchObject({ findings: [], toolRequest: null });
    expect(parsePublicAuditLunaResponseV1(response({
      kind: "recheck_control",
      controlId: "DS-HDR-01",
      hostname: "example.org",
      phase: "before_consent",
    }), validRun(), PUBLIC_AUDIT_SOURCES_V1)).toMatchObject({
      toolRequest: { kind: "recheck_control", controlId: "DS-HDR-01" },
    });
  });

  it("accepts only a source reference and exact version already declared by the run", () => {
    expect(parsePublicAuditLunaResponseV1(response({
      kind: "retrieve_registered_source",
      sourceRef: "eu-gdpr",
      version: "eu-gdpr-v1",
    }), validRun(), PUBLIC_AUDIT_SOURCES_V1)).toMatchObject({
      toolRequest: { kind: "retrieve_registered_source", sourceRef: "eu-gdpr", version: "eu-gdpr-v1" },
    });
  });

  it("accepts a no-argument request to inspect only the initial consent UI", () => {
    expect(parsePublicAuditLunaResponseV1(response({ kind: "inspect_consent_ui" }), validRun(), PUBLIC_AUDIT_SOURCES_V1))
      .toMatchObject({ toolRequest: { kind: "inspect_consent_ui" } });
  });

  it.each([
    { kind: "recheck_control", controlId: "DS-PRIV-05", hostname: "example.org", phase: "before_consent" },
    { kind: "recheck_control", controlId: "DS-HDR-01", hostname: "attacker.example", phase: "before_consent" },
    { kind: "recheck_control", controlId: "DS-HDR-01", hostname: "example.org", phase: "after_payment" },
    { kind: "retrieve_registered_source", sourceRef: "eu-gdpr", version: "eu-gdpr-v2" },
    { kind: "retrieve_registered_source", sourceRef: "eu-gdpr", version: "eu-gdpr-v1", url: "https://attacker.example" },
    { kind: "inspect_consent_ui", phase: "accepted" },
    { kind: "inspect_consent_ui", hostname: "attacker.example" },
    { kind: "inspect_consent_ui", selector: "button" },
    { kind: "inspect_consent_ui", script: "fetch('https://attacker.example')" },
  ])("rejects an unregistered or unsafe tool request: %o", (toolRequest) => {
    expect(() => parsePublicAuditLunaResponseV1(response(toolRequest), validRun(), PUBLIC_AUDIT_SOURCES_V1))
      .toThrow("public_audit_luna_response_invalid");
  });

  it("rejects arbitrary text, extra fields, and multiple requested actions", () => {
    expect(() => parsePublicAuditLunaResponseV1({ ...response(null), explanation: "secret" }, validRun(), PUBLIC_AUDIT_SOURCES_V1))
      .toThrow("public_audit_luna_response_invalid");
    expect(() => parsePublicAuditLunaResponseV1(response([
      { kind: "recheck_control", controlId: "DS-HDR-01", hostname: "example.org", phase: "before_consent" },
    ]), validRun(), PUBLIC_AUDIT_SOURCES_V1)).toThrow("public_audit_luna_response_invalid");
  });

  it("validates findings against evidence and sources from the same run", () => {
    const invalidFinding = {
      findingId: "7d4be4d9-95d8-4fdb-8640-18e9f4d72a75",
      findingCode: "security_header_missing",
      classification: "technical",
      phase: "before_consent",
      status: "accredited",
      severity: "moderate",
      certainty: "confirmed",
      evidenceRefs: ["evidence:outside-run"],
      sourceRefs: [],
      legalBasisRefs: [],
    };
    expect(() => parsePublicAuditLunaResponseV1({ ...response(null), findings: [invalidFinding] }, validRun(), PUBLIC_AUDIT_SOURCES_V1))
      .toThrow("public_audit_luna_response_invalid");
  });
});
