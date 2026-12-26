import type { PublicAuditPublishedBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import type { PublishedConsentClickV2 } from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
import type { PublicAuditPublishedConsentChoiceV2 } from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
import type { PublicAuditPublishedClarityBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-clarity-before-choice-v1";
import {
  parsePublicAuditPublishedReportV2,
  publishDeterministicMeasurementsV1,
  calculatePublicAuditRubricV2,
  type PublicAuditFactGroupV2,
  type PublicAuditPublishedReportV2,
  type PublicAuditPublishedReportV2Context,
  type PublicAuditRunV2,
  parsePublicAuditCaptureDeterministicFactsV2,
  type PublicAuditFindingV1,
  type PublicAuditPublishedEvidenceV1,
  type PublicAuditPublishedDataFlowV1,
  type PublicAuditSourceV1,
  type PublicAuditPublishedLegalConsequenceV1,
  type PublicAuditModelAdvisoryV2,
  type PublicAuditRequestedUrl404AdmissionContextV1,
  type PublicAuditPublishedLegitimateInterestOptionsV2,
  parsePublicAuditAccessibilityMeasurementsV1,
  parsePublicAuditPerformanceMeasurementsV1,
  type PublicAuditAccessibilityMeasurementV1,
  type PublicAuditPerformanceMeasurementV1,
  type PublicAuditTransparencyMeasurementV1,
} from "@desarrolloseguro/core";
import type { PublicAuditPublishedConsentNoticeV2 } from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import type { PublicAuditCausalValidationV1 } from "@desarrolloseguro/core";
import {
  publishVisualEvidenceV1,
  type PublicAuditVisualAbsenceEvidenceV1,
} from "@desarrolloseguro/core/public-audit-visual-evidence-v1";
import { publishPublicAuditSingleScoreV1 } from "@desarrolloseguro/core/public-audit-published-single-score-v1";
import { PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION } from "@desarrolloseguro/core/public-audit-single-score-v1";
import {
  buildPublicAuditSingleScoreControls,
  type PublicAuditSingleScoreControlsInput,
} from "./public-audit-single-score-controls.js";
import type { PublicAuditPublishedSecurityDimensionV1 } from "@desarrolloseguro/core/public-audit-published-security-dimension-v1";

const INPUT_KEYS = [
  "reportId", "run", "findings", "modelAdvisories", "factGroups", "sources", "evidence", "recipientObservationStatus",
  "dataFlows", "legalConsequences", "diagnostics", "limitations", "summaryCode", "facts", "scoreSignals",
];
/** Campos opcionales de la entrada: su ausencia deja el informe exactamente igual que antes. */
const OPTIONAL_INPUT_KEYS = ["legitimateInterestOptions", "performanceMeasurements", "accessibilityMeasurements", "consentStage", "consentNotice", "securityDimension", "visualAbsenceEvidence", "transparencyMeasurement", "pageLoadCauseCode", "consentChoice", "consentClicks", "clarityBeforeChoice", "beforeChoiceConnections"];
const ASSISTED_ANALYSIS_NOT_AVAILABLE = "assisted_analysis_not_available";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export type PublicAuditReportScoreSignalsV2 = Pick<PublicAuditSingleScoreControlsInput,
  "measured" | "afterRejectObserved" | "nonExemptCookiesBeforeChoice" | "installedBeforeChoiceWithheld" | "noticeOrderDiscordantBefore" |
  "noticeVisualEvidencePerLoad" | "concordantRejections" |
  "substituteLoads" | "substituteCountedInL2" | "rejectBehindConfigure" | "substituteExclusionExplained" | "substituteExclusionScope" | "security" | "tlsCapEligibleFindingIds" | "clarity" | "beforeChoice">;

export type PublicAuditReportAssemblerV2Input = {
  reportId: string;
  run: PublicAuditRunV2;
  findings: PublicAuditFindingV1[];
  modelAdvisories: PublicAuditModelAdvisoryV2[];
  factGroups: PublicAuditFactGroupV2[];
  sources: PublicAuditSourceV1[];
  evidence: PublicAuditPublishedEvidenceV1[];
  recipientObservationStatus: "observed" | "none_observed" | "unknown";
  dataFlows: PublicAuditPublishedDataFlowV1[];
  legalConsequences: PublicAuditPublishedLegalConsequenceV1[];
  diagnostics: unknown;
  limitations: unknown;
  summaryCode: "audit_complete" | "audit_incomplete" | "accredited_findings" | "confirmed_legal_violation";
  facts: unknown;
  legitimateInterestOptions?: PublicAuditPublishedLegitimateInterestOptionsV2;
  performanceMeasurements?: PublicAuditPerformanceMeasurementV1[];
  /** Filas de accesibilidad (ACC1), una por perfil. Ausentes, el informe no cambia. */
  accessibilityMeasurements?: PublicAuditAccessibilityMeasurementV1[];
  consentStage?: PublicAuditPublishedConsentStageV2;
  consentNotice?: PublicAuditPublishedConsentNoticeV2;
  consentChoice?: PublicAuditPublishedConsentChoiceV2;
  consentClicks?: PublishedConsentClickV2[];
  /** Recortes de las dos cargas sin aviso. Solo llegan sus hashes al informe, y solo si el tope 39 se aplica. */
  visualAbsenceEvidence?: PublicAuditVisualAbsenceEvidenceV1;
  /** Nota propia de la dimensión de seguridad. Ausente: el informe no lleva `securityDimension`. */
  securityDimension?: PublicAuditPublishedSecurityDimensionV1;
  /** Lo leído de Microsoft Clarity en las cargas limpias (dictamen 49). Ausente: ninguna carga lo vio. */
  clarityBeforeChoice?: PublicAuditPublishedClarityBeforeChoiceV1;
  beforeChoiceConnections?: PublicAuditPublishedBeforeChoiceV1;
  /** Lo observado que la lista de controles de la nota única necesita y el informe no lleva. */
  scoreSignals: PublicAuditReportScoreSignalsV2;
  /** La carga de la portada agotó la espera. Ausente: el informe no lo lleva. */
  pageLoadCauseCode?: "page_load_incomplete";
  /** Transparencia, peso cero. Ausente: el informe no la lleva. */
  transparencyMeasurement?: PublicAuditTransparencyMeasurementV1;
};

/** Builds and causally validates a public V2 report; it never creates identities or performs I/O. */
export function assemblePublicAuditReportV2(
  input: PublicAuditReportAssemblerV2Input,
  causalValidation: PublicAuditCausalValidationV1,
  requestedUrl404Context?: PublicAuditRequestedUrl404AdmissionContextV1,
): PublicAuditPublishedReportV2 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, INPUT_KEYS, OPTIONAL_INPUT_KEYS) || !UUID.test(input.reportId) ||
        !isRecord(input.run) || input.reportId === input.run.runId || !isRecord(causalValidation) ||
        !Array.isArray(causalValidation.causalRuleRefs) ||
        typeof causalValidation.validateCausalGroup !== "function") invalid();
    const run = input.run;
    const facts = parsePublicAuditCaptureDeterministicFactsV2(input.facts);
    // Las filas de rendimiento se validan con el contrato de core frente a la evidencia publicada del informe.
    const performanceMeasurements = input.performanceMeasurements === undefined
      ? undefined
      : parsePublicAuditPerformanceMeasurementsV1(input.performanceMeasurements, {
        evidenceRefs: input.evidence.map(({ evidenceRef }) => evidenceRef),
      });
    // Las filas de accesibilidad se validan con el contrato de core; no llevan evidencia propia.
    const accessibilityMeasurements = input.accessibilityMeasurements === undefined
      ? undefined
      : parsePublicAuditAccessibilityMeasurementsV1(input.accessibilityMeasurements);
    if (facts.runId !== run.runId || facts.requestedHostname !== run.hostname || facts.requestId !== run.deterministicMeasurements.requestId) invalid();
    const rubric = {
      rubricVersion: PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION,
      groups: calculatePublicAuditRubricV2(rubricInputOf(input)).groups,
    };
    const score = publishPublicAuditSingleScoreV1(buildPublicAuditSingleScoreControls({
      ...input.scoreSignals,
      essentialObservation: run.coverage.essentialObservationStatus,
      factGroups: input.factGroups,
      rubricGroups: rubric.groups,
      findings: input.findings,
      ...(input.consentStage === undefined ? {} : { consentStage: input.consentStage }),
      ...(input.consentNotice === undefined ? {} : { consentNotice: input.consentNotice }),
      ...(input.consentChoice === undefined ? {} : { consentChoice: input.consentChoice }),
      ...(performanceMeasurements === undefined ? {} : { performanceMeasurements }),
    }), {
      noticeVisualEvidencePerLoad: input.scoreSignals.noticeVisualEvidencePerLoad,
      concordantRejections: input.scoreSignals.concordantRejections,
      substituteLoads: input.scoreSignals.substituteLoads,
      substituteCountedInL2: input.scoreSignals.substituteCountedInL2,
      rejectBehindConfigure: input.scoreSignals.rejectBehindConfigure,
      substituteExclusionExplained: input.scoreSignals.substituteExclusionExplained,
      substituteExclusionScope: input.scoreSignals.substituteExclusionScope,
    });
    const candidate = {
      policyVersion: "public-audit-published-report-v2",
      reportId: input.reportId,
      runId: run.runId,
      hostname: run.hostname,
      finalHostname: run.finalHostname,
      finalScheme: run.finalScheme,
      profileVersion: run.profileVersion,
      deterministicRulesVersion: run.deterministicRulesVersion,
      rubricVersion: rubric.rubricVersion,
      presentationCatalogVersion: "public-audit-published-copy-v1",
      summaryCode: input.summaryCode,
      status: run.status,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
      redirectChain: run.redirectChain,
      timeline: run.stages.map(({ stage, state, causeCode }) => ({
        stage, state, ...(state === "complete" ? {} : { causeCode: causeCode ?? "assessment_incomplete", diagnosticCode: "assessment_incomplete" as const }),
        startedAt: run.startedAt, completedAt: run.completedAt,
      })),
      consentStates: run.consentStates,
      observations: run.observations.map((observation) => ({
        controlId: observation.controlId,
        phase: observation.phase,
        observedAt: observation.observedAt,
        status: observation.outcome === "not_observed" ? "unknown" : "observed",
        outcome: observation.outcome,
        causeCode: observation.outcome === "not_observed" ? observation.summaryCode : null,
        evidenceRefs: observation.evidenceRefs,
      })),
      findings: input.findings,
      modelAdvisories: input.modelAdvisories,
      causalGroupingVersion: "public-audit-fact-grouping-v1",
      factGroups: input.factGroups,
      score,
      rubric,
      sources: input.sources,
      evidence: input.evidence,
      recipientObservationStatus: input.recipientObservationStatus,
      dataFlows: input.dataFlows,
      legalConsequences: input.legalConsequences,
      coverage: {
        observedControlCount: run.observations.filter(({ outcome }) => outcome !== "not_observed").length,
        unobserved: run.coverage.unobserved.map((item) => ({ ...item, diagnosticCode: "assessment_incomplete" as const })),
        essentialObservationStatus: run.coverage.essentialObservationStatus,
      },
      diagnostics: addIncompleteDiagnostics(input.diagnostics, run),
      limitations: input.limitations,
      navigationEventsVersion: run.navigationEventsVersion,
      navigationEvents: run.navigationEvents,
      deterministicMeasurements: publishDeterministicMeasurementsV1(run.deterministicMeasurements),
      ...(input.legitimateInterestOptions === undefined ? {} : { legitimateInterestOptions: input.legitimateInterestOptions }),
      ...(performanceMeasurements === undefined ? {} : { performanceMeasurements }),
      ...(accessibilityMeasurements === undefined ? {} : { accessibilityMeasurements }),
      ...(input.consentStage === undefined ? {} : { consentStage: input.consentStage }),
      ...(input.consentNotice === undefined ? {} : { consentNotice: input.consentNotice }),
      ...(input.consentChoice === undefined ? {} : { consentChoice: input.consentChoice }),
      ...(input.consentClicks === undefined ? {} : { consentClicks: input.consentClicks }),
      ...(input.securityDimension === undefined ? {} : { securityDimension: input.securityDimension }),
      ...(input.pageLoadCauseCode === undefined ? {} : { pageLoadCauseCode: input.pageLoadCauseCode }),
      ...(score.appliedCap?.reason !== "no_notice_non_exempt_cookies" || input.visualAbsenceEvidence === undefined
        ? {}
        : { visualEvidence: publishVisualEvidenceV1(input.visualAbsenceEvidence) }),
      ...(input.transparencyMeasurement === undefined ? {} : { transparencyMeasurement: input.transparencyMeasurement }),
      ...(input.clarityBeforeChoice === undefined ? {} : { clarityBeforeChoice: input.clarityBeforeChoice }),
      ...(input.beforeChoiceConnections === undefined ? {} : { beforeChoiceConnections: input.beforeChoiceConnections }),
    };
    const context: PublicAuditPublishedReportV2Context = {
      run,
      causalRuleRefs: causalValidation.causalRuleRefs,
      validateCausalGroup: causalValidation.validateCausalGroup,
      ...(requestedUrl404Context === undefined ? {} : { requestedUrl404Context }),
    };
    return parsePublicAuditPublishedReportV2(candidate, context);
  } catch (error) {
    throw new Error("public_audit_report_assembler_v2_invalid", { cause: error });
  }
}

function rubricInputOf(input: Pick<PublicAuditReportAssemblerV2Input, "run" | "findings" | "factGroups" | "evidence" | "sources">) {
  return {
    essentialObservationStatus: input.run.coverage.essentialObservationStatus,
    findings: input.findings,
    factGroups: input.factGroups.map((group) => ({
      factGroupRef: group.factGroupRef,
      findingIds: group.findingIds,
      evidenceRefs: group.evidenceRefs,
      ...(group.scaleBasis === undefined ? {} : { scaleBasis: group.scaleBasis }),
      ...(group.verifiedOrganizations === undefined ? {} : { verifiedOrganizations: group.verifiedOrganizations }),
    })),
    evidenceRefs: input.evidence.map(({ evidenceRef }) => evidenceRef),
    sourceRefs: input.sources.map(({ sourceRef }) => sourceRef),
  };
}

function addIncompleteDiagnostics(value: unknown, run: PublicAuditRunV2): unknown {
  if (!isRecord(value) || !Array.isArray(value.diagnostics) || !Array.isArray(value.limitations)) invalid();
  const diagnostics = value.diagnostics.map((item) => {
    if (!isRecord(item)) invalid();
    return item;
  });
  for (const stage of run.stages) {
    if (stage.state === "complete") continue;
    // Luna omitida por diseño (sin análisis asistido en esta versión) tiene su propio estado: no es un fallo.
    // Cualquier otra etapa no completa, también una omitida, se sigue reportando como fallo.
    if (stage.stage === "luna_analysis" && stage.state === "skipped" && stage.causeCode === ASSISTED_ANALYSIS_NOT_AVAILABLE) {
      if (!diagnostics.some((item) => item.stage === stage.stage && item.code === ASSISTED_ANALYSIS_NOT_AVAILABLE &&
          item.effect === "stage_skipped")) {
        diagnostics.push({ stage: stage.stage, code: ASSISTED_ANALYSIS_NOT_AVAILABLE, effect: "stage_skipped" });
      }
      continue;
    }
    if (!diagnostics.some((item) => item.stage === stage.stage &&
        item.code === "assessment_incomplete" && item.effect === "stage_failed")) {
      diagnostics.push({ stage: stage.stage, code: "assessment_incomplete", effect: "stage_failed" });
    }
  }
  for (const item of run.coverage.unobserved) {
    if (!diagnostics.some((diagnostic) => diagnostic.stage === item.stage && diagnostic.code === "assessment_incomplete" &&
        diagnostic.effect === "coverage_gap" && diagnostic.controlId === item.controlId)) {
      diagnostics.push({ stage: item.stage, code: "assessment_incomplete", effect: "coverage_gap", controlId: item.controlId });
    }
  }
  return { policyVersion: "public-audit-diagnostics-v1", diagnostics, limitations: value.limitations };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[], optional: readonly string[] = []): boolean {
  const keys = Object.keys(value);
  return keys.every((key) => expected.includes(key) || optional.includes(key)) &&
    expected.every((key) => Object.hasOwn(value, key));
}

function invalid(): never {
  throw new Error("public_audit_report_assembler_v2_invalid");
}
