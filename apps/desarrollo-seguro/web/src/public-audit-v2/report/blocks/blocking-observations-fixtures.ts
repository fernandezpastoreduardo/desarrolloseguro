import { parsePublicAuditPublicReportV2, type PublicAuditPublishedReportV2 } from "@desarrolloseguro/core";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";

type Gap = { controlId: string; stage: string; causeCode: string };

/** Informe V2 sin nota con huecos de cobertura y, opcionalmente, la medición de cabeceras no completada. */
export function reportWithBlockingCauses(input: { gaps: readonly Gap[]; headersCause?: string }): PublicAuditPublishedReportV2 {
  const base = reportWithScoreV3({ score: null, unavailableReason: "essential_observation_incomplete" }, "incomplete");
  const measurements = base.deterministicMeasurements;
  const headersRow = input.headersCause === undefined ? [] : [{
    policyVersion: "public-audit-deterministic-observation-v1",
    observationRef: "measurement-headers-observation",
    controlId: "DS-HDR-01",
    phase: "before_consent",
    status: "unknown",
    outcome: "inconclusive",
    causeCode: input.headersCause,
    observedAt: null,
    evidenceRefs: [],
  }];
  const timeline = base.timeline.map((entry) => {
    const gap = input.gaps.find(({ stage }) => stage === entry.stage);
    return gap === undefined ? entry : { ...entry, state: "incomplete", causeCode: gap.causeCode, diagnosticCode: "assessment_incomplete" };
  });
  const diagnostics = [
    ...base.diagnostics.diagnostics.filter(({ stage }) => !input.gaps.some((gap) => gap.stage === stage)),
    ...input.gaps.map((gap) => ({ stage: gap.stage, code: gap.causeCode, effect: "coverage_gap", controlId: gap.controlId })),
  ];
  return parsePublicAuditPublicReportV2({
    ...base,
    timeline,
    diagnostics: { ...base.diagnostics, diagnostics },
    coverage: {
      ...base.coverage,
      unobserved: input.gaps.map((gap) => ({ ...gap, diagnosticCode: "assessment_incomplete" })),
    },
    deterministicMeasurements: { ...measurements, observations: [...measurements.observations, ...headersRow] },
  });
}
