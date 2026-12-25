import { describe, expect, it } from "vitest";
import {
  parsePublicAuditRunV1,
  PUBLIC_AUDIT_RUN_VERSION,
  type PublicAuditRunV1,
} from "./public-audit-contract-v1.js";

const validRun = (): PublicAuditRunV1 => ({
  policyVersion: PUBLIC_AUDIT_RUN_VERSION,
  runId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  finalHostname: "www.example.org",
  profileVersion: "public-profile-1",
  deterministicRulesVersion: "rules-1",
  lunaModelVersion: "luna-production-1",
  startedAt: "2026-12-09T10:00:00.000Z",
  completedAt: "2026-12-09T10:02:00.000Z",
  status: "complete",
  redirectChain: [{
    fromHostname: "example.org",
    toHostname: "www.example.org",
    statusCode: 301,
  }],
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
  sources: [{ sourceRef: "source-observation-1", version: "2026-12" }],
  observations: [{
    controlId: "DS-PRIV-05",
    phase: "before_consent",
    observedAt: "2026-12-09T10:00:10.000Z",
    outcome: "fail",
    severity: "grave",
    certainty: "confirmed",
    summaryCode: "cookie_before_consent",
    evidenceRefs: ["evidence-cookie-1"],
    sourceRefs: ["source-observation-1"],
  }],
  coverage: {
    observedControlIds: ["DS-PRIV-05"],
    unobserved: [{
      controlId: "DS-PRIV-06",
      stage: "capture",
      causeCode: "browser_timeout",
    }],
    essentialObservationStatus: "complete",
  },
});

describe("public audit run contract v1", () => {
  it("parses a bounded versioned run with explicit consent and coverage states", () => {
    expect(parsePublicAuditRunV1(validRun())).toEqual(validRun());
  });

  it.each([
    { policyVersion: "public-audit-run-v2" },
    { hostname: "http://example.org/path?token=secret" },
    { deterministicRulesVersion: "" },
    { redirectChain: [{ fromHostname: "attacker.example", toHostname: "www.example.org", statusCode: 302 }] },
    { lunaModelVersion: null },
    { startedAt: "2026-02-31T10:00:00.000Z" },
    { stages: [{ stage: "capture", state: "complete" }] },
    { completedAt: "2026-12-09T09:00:00.000Z" },
    { consentStates: { before_consent: "observed" } },
    { status: "complete", stages: [{ stage: "capture", state: "failed" }] },
    { unexpectedPayload: "raw response body" },
    { observations: [{ ...validRun().observations[0], evidence: "Set-Cookie: session=secret" }] },
    { observations: [{ ...validRun().observations[0], severity: "serious" }] },
  ])("rejects malformed or out-of-contract data: %o", (override) => {
    expect(() => parsePublicAuditRunV1({ ...validRun(), ...override })).toThrow(
      "public_audit_run_invalid",
    );
  });

  it("requires concrete failure causes when essential observation is incomplete", () => {
    const invalid = validRun();
    invalid.coverage.essentialObservationStatus = "incomplete";
    invalid.coverage.unobserved = [];
    expect(() => parsePublicAuditRunV1(invalid)).toThrow("public_audit_run_invalid");
  });

  it("keeps an incomplete result when a completed capture could not observe an essential control", () => {
    const incomplete = validRun();
    incomplete.status = "incomplete";
    incomplete.coverage.essentialObservationStatus = "incomplete";
    expect(parsePublicAuditRunV1(incomplete).status).toBe("incomplete");
  });

  it("accepts an incomplete run whose stage was explicitly skipped with a cause", () => {
    const incomplete = validRun();
    incomplete.status = "incomplete";
    incomplete.lunaModelVersion = null;
    incomplete.stages = incomplete.stages.map((stage) => stage.stage === "luna_analysis"
      ? { stage: stage.stage, state: "skipped", causeCode: "model_unavailable" }
      : stage);
    expect(parsePublicAuditRunV1(incomplete).status).toBe("incomplete");
  });

  it.each(["assisted_analysis_not_available", "capture_observation_incomplete"])(
    "accepts a complete run with Luna omitted under the cause %s (la causa propia y la antigua siguen válidas)",
    (causeCode) => {
      const complete = validRun();
      complete.lunaModelVersion = null;
      complete.stages = complete.stages.map((stage) => stage.stage === "luna_analysis"
        ? { stage: stage.stage, state: "skipped", causeCode }
        : stage);
      complete.coverage = { ...complete.coverage, unobserved: [{ controlId: "DS-CAPTURE-01", stage: "capture", causeCode: "capture_observation_incomplete" }] };
      expect(parsePublicAuditRunV1(complete).status).toBe("complete");
    },
  );

  it("rejects observations whose evidence or source references are duplicated", () => {
    const invalid = validRun();
    invalid.observations[0].evidenceRefs = ["evidence-cookie-1", "evidence-cookie-1"];
    expect(() => parsePublicAuditRunV1(invalid)).toThrow("public_audit_run_invalid");
  });

  it("rejects orphan source references", () => {
    const invalid = validRun();
    invalid.sources = [];
    expect(() => parsePublicAuditRunV1(invalid)).toThrow("public_audit_run_invalid");
  });

  it("rejects oversized redirect, observation, and evidence-reference collections", () => {
    const tooManyRedirects = validRun();
    tooManyRedirects.redirectChain = Array.from({ length: 21 }, () => ({
      fromHostname: "example.org",
      toHostname: "example.org",
      statusCode: 302,
    }));
    expect(() => parsePublicAuditRunV1(tooManyRedirects)).toThrow("public_audit_run_invalid");

    const tooManyObservations = validRun();
    tooManyObservations.observations = Array.from({ length: 2_001 }, () => validRun().observations[0]);
    expect(() => parsePublicAuditRunV1(tooManyObservations)).toThrow("public_audit_run_invalid");

    const tooManyEvidenceRefs = validRun();
    tooManyEvidenceRefs.observations[0].evidenceRefs = Array.from(
      { length: 65 },
      (_, index) => `evidence-${index}`,
    );
    expect(() => parsePublicAuditRunV1(tooManyEvidenceRefs)).toThrow("public_audit_run_invalid");
  });
});
