import { describe, expect, it } from "vitest";
import {
  createPublicAuditCausalValidationV1,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditRunV2,
  PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1,
} from "@desarrolloseguro/core";
import { PUBLISHED_CONSENT_NOTICE_VERSION_V2, type PublicAuditPublishedConsentNoticeV2 } from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import { publicAuditV2PersistenceFixture } from "@desarrolloseguro/persistence/public-audit-v2-persistence-fixture";
import { assemblePublicAuditReportV2, type PublicAuditReportAssemblerV2Input } from "./public-audit-report-assembler-v2.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174300";

/** A run whose consent phases were never reached: baseline observed, everything after it incomplete. */
function incompleteRun(luna: "skipped" | "failed" = "failed") {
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
      stage("deterministic_checks", true),
      luna === "skipped"
        ? { stage: "luna_analysis", state: "skipped", causeCode: "assisted_analysis_not_available" }
        : stage("luna_analysis", false),
      stage("persistence", true),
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

function input(luna: "skipped" | "failed" = "failed"): PublicAuditReportAssemblerV2Input {
  const { run, facts } = incompleteRun(luna);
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
    scoreSignals: {
      measured: { P1: false, P2: false, P3: false, P4: false, L1: false, L2: false, L3: false },
      afterRejectObserved: false, noticeVisualEvidencePerLoad: false, concordantRejections: 0, clarity: { status: "not_applicable", deduction: 0 },  substituteLoads: ["not_exercised", "not_exercised"], substituteCountedInL2: false,
      rejectBehindConfigure: false, substituteExclusionExplained: false, substituteExclusionScope: "unknown", nonExemptCookiesBeforeChoice: null, tlsCapEligibleFindingIds: [],
    },
  };
}

describe("assemblePublicAuditReportV2", () => {
  it.each([["functional_only", "Solo funcionales"], ["technical_only", "Solo técnicas"], ["necessary_only", "Aceptar necesarias"]] as const)("publica el hecho «%s» de la primera capa aunque L4 no se evalúe", (rejection, substitute) => {
    const consentNotice: PublicAuditPublishedConsentNoticeV2 = {
      version: PUBLISHED_CONSENT_NOTICE_VERSION_V2, visible: "yes", appearedAfterMs: 100, observedMs: 5000,
      visibleWithoutScrolling: true, options: ["accept", "configure"], trackingOrder: "no_tracking_cookies",
      loadsAgree: true, firstLayer: { readComplete: true, rejection, acknowledgeOnly: false, substitute },
    };
    const report = assemblePublicAuditReportV2({ ...input(), consentNotice }, createPublicAuditCausalValidationV1());
    expect(report.consentNotice).toEqual(consentNotice);
  });

  it("publishes an incomplete run as an unscored report that lists the gap", () => {
    const report = assemblePublicAuditReportV2(input(), createPublicAuditCausalValidationV1());

    expect(report).toMatchObject({
      status: "incomplete",
      reportId: REPORT_ID,
      score: { state: "not_evaluable", value: null, reasonCodes: ["coverage_below_minimum"] },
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

  it("gives an omitted Luna its own skipped diagnostic instead of a failed assessment", () => {
    const report = assemblePublicAuditReportV2(input("skipped"), createPublicAuditCausalValidationV1());

    expect(report.diagnostics.diagnostics).toContainEqual({
      stage: "luna_analysis", code: "assisted_analysis_not_available", effect: "stage_skipped",
    });
    expect(report.diagnostics.diagnostics).not.toContainEqual({
      stage: "luna_analysis", code: "assessment_incomplete", effect: "stage_failed",
    });
    // La omisión de Luna no oculta fallos reales de otras etapas.
    expect(report.diagnostics.diagnostics).toContainEqual({
      stage: "capture", code: "assessment_incomplete", effect: "stage_failed",
    });
  });

  it("keeps reporting a real Luna failure as a failed stage, never as skipped", () => {
    const report = assemblePublicAuditReportV2(input("failed"), createPublicAuditCausalValidationV1());

    expect(report.diagnostics.diagnostics).toContainEqual({
      stage: "luna_analysis", code: "assessment_incomplete", effect: "stage_failed",
    });
    expect(report.diagnostics.diagnostics.some(({ effect }) => effect === "stage_skipped")).toBe(false);
  });

  it("keeps reporting a skipped stage without the Luna skip cause as a failed assessment", () => {
    const base = input("skipped");
    const run = { ...base.run, stages: base.run.stages.map((item) =>
      item.stage === "capture" ? { stage: "capture", state: "skipped", causeCode: "not_run" } : item) };
    const report = assemblePublicAuditReportV2({ ...base, run } as PublicAuditReportAssemblerV2Input,
      createPublicAuditCausalValidationV1());

    expect(report.diagnostics.diagnostics).toContainEqual({ stage: "capture", code: "assessment_incomplete", effect: "stage_failed" });
    expect(report.diagnostics.diagnostics.some(({ effect, stage }) => effect === "stage_skipped" && stage === "capture")).toBe(false);
  });

  it("rejects a report id equal to the run id and unexpected input keys", () => {
    const base = input();
    expect(() => assemblePublicAuditReportV2({ ...base, reportId: (base.run as { runId: string }).runId },
      createPublicAuditCausalValidationV1())).toThrow("public_audit_report_assembler_v2_invalid");
    expect(() => assemblePublicAuditReportV2({ ...base, extra: true } as never,
      createPublicAuditCausalValidationV1())).toThrow("public_audit_report_assembler_v2_invalid");
  });
});
