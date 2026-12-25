import { describe, expect, it } from "vitest";
import {
  createPublicAuditCausalValidationV1,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditRunV2,
  PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1,
} from "@desarrolloseguro/core";
import { publicAuditV2PersistenceFixture } from "@desarrolloseguro/persistence/public-audit-v2-persistence-fixture";
import { assemblePublicAuditReportV2, type PublicAuditReportAssemblerV2Input } from "./public-audit-report-assembler-v2.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174300";

/** A run whose consent phases were never reached: baseline observed, everything after it incomplete. */
function incompleteRun() {
  const fixture = publicAuditV2PersistenceFixture({ hostname: "example.org" });
  const captureFacts = structuredClone(fixture.captureFacts) as ReturnType<typeof parsePublicAuditCaptureDeterministicFactsV2>;
  const unreached = "capture_observation_incomplete" as const;
  captureFacts.captureComplete = false;
  captureFacts.captureCauseCode = unreached;
  for (const branch of captureFacts.branches) {
    for (const phase of branch.phases) {
      if (phase.phase === "before_consent") continue;
      for (const checkpoint of phase.checkpoints) {
        checkpoint.status = "incomplete";
        checkpoint.observedAt = null;
        checkpoint.causeCode = unreached;
        checkpoint.sourceCauses = { network: unreached, dns: unreached, tls: unreached, headers: unreached };
      }
      phase.sources = { network: "incomplete", dns: "incomplete", tls: "incomplete", headers: "incomplete" };
      phase.causes = { network: unreached, dns: unreached, tls: unreached, headers: unreached };
    }
  }
  const facts = parsePublicAuditCaptureDeterministicFactsV2(captureFacts);
  const stage = (name: string, complete: boolean) => ({
    stage: name, state: complete ? "complete" : "incomplete", ...(complete ? {} : { causeCode: unreached }),
  });
  const run = parsePublicAuditRunV2({
    ...(fixture.run as object),
    status: "incomplete",
    lunaModelVersion: null,
    stages: [
      stage("target_resolution", true), stage("navigation", true), stage("capture", false), stage("consent", false),
      stage("deterministic_checks", true), stage("luna_analysis", false), stage("persistence", true),
    ],
    consentStates: { before_consent: "observed", rejected: "unavailable", accepted: "unavailable", withdrawn: "unavailable" },
    coverage: {
      observedControlIds: [],
      unobserved: [{ controlId: "DS-CONSENT-01", stage: "consent", causeCode: unreached }],
      essentialObservationStatus: "incomplete",
    },
  }, { facts });
  return { run, facts };
}

function input(): PublicAuditReportAssemblerV2Input {
  const { run, facts } = incompleteRun();
  return {
    reportId: REPORT_ID,
    run,
    facts,
    findings: [],
    modelAdvisories: [],
    factGroups: [],
    sources: [],
    evidence: [],
    recipientObservationStatus: "unknown",
    dataFlows: [],
    legalConsequences: [],
    diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics: [], limitations: [] },
    limitations: [],
    summaryCode: "audit_incomplete",
  };
}

describe("assemblePublicAuditReportV2", () => {
  it("publishes an incomplete run as an unscored report that lists the gap", () => {
    const report = assemblePublicAuditReportV2(input(), createPublicAuditCausalValidationV1());

    expect(report).toMatchObject({
      status: "incomplete",
      reportId: REPORT_ID,
      score: { state: "not_evaluable", value: null, reasonCodes: ["essential_observation_incomplete"] },
      coverage: { essentialObservationStatus: "incomplete" },
    });
    expect(report.coverage.unobserved).toEqual([
      { controlId: "DS-CONSENT-01", stage: "consent", causeCode: "capture_observation_incomplete", diagnosticCode: "assessment_incomplete" },
    ]);
  });

  it("carries the transparency measurement without changing score, rubric or coverage", () => {
    const transparencyMeasurement = {
      measurementVersion: "public-audit-transparency-v1" as const,
      observedAt: "2026-12-25T10:00:00.000Z",
      signals: PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.map((code) => ({ code, state: "not_measured" as const })),
      declaration: null,
    };
    const base = input();
    const without = assemblePublicAuditReportV2(base, createPublicAuditCausalValidationV1());
    const { transparencyMeasurement: published, ...rest } = assemblePublicAuditReportV2(
      { ...base, transparencyMeasurement }, createPublicAuditCausalValidationV1(),
    );

    expect(published).toEqual(transparencyMeasurement);
    expect(rest).toEqual(without);
  });

  it("rejects a report id equal to the run id and unexpected input keys", () => {
    const base = input();
    expect(() => assemblePublicAuditReportV2({ ...base, reportId: (base.run as { runId: string }).runId },
      createPublicAuditCausalValidationV1())).toThrow("public_audit_report_assembler_v2_invalid");
    expect(() => assemblePublicAuditReportV2({ ...base, extra: true } as never,
      createPublicAuditCausalValidationV1())).toThrow("public_audit_report_assembler_v2_invalid");
  });
});
