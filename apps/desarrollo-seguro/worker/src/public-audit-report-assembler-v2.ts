import {
  parsePublicAuditPublishedReportV2,
  publishDeterministicMeasurementsV1,
  calculatePublicAuditRubricV2,
  calculatePublicAuditRubricV3,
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
} from "@desarrolloseguro/core";
import type { PublicAuditPublishedConsentNoticeV2 } from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import type { PublicAuditCausalValidationV1 } from "@desarrolloseguro/core";
import type { PublicAuditPublishedScoreV3V2 } from "@desarrolloseguro/core/public-audit-published-score-v3-v2";
import type { PublicAuditPublishedScoreV4V2 } from "@desarrolloseguro/core/public-audit-published-score-v4-v2";
import type { PublicAuditPublishedSecurityDimensionV1 } from "@desarrolloseguro/core/public-audit-published-security-dimension-v1";

const INPUT_KEYS = [
  "reportId", "run", "findings", "modelAdvisories", "factGroups", "sources", "evidence", "recipientObservationStatus",
  "dataFlows", "legalConsequences", "diagnostics", "limitations", "summaryCode", "facts",
];
/** Campos opcionales de la entrada: su ausencia deja el informe exactamente igual que antes. */
const OPTIONAL_INPUT_KEYS = ["legitimateInterestOptions", "performanceMeasurements", "accessibilityMeasurements", "consentStage", "consentNotice", "scoreV3", "scoreV4", "securityDimension", "rubricVersion"];
const ASSISTED_ANALYSIS_NOT_AVAILABLE = "assisted_analysis_not_available";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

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
  /** Nota V3 ya calculada por el compositor (T5b). Ausente: el informe no lleva `scoreV3`. */
  scoreV3?: PublicAuditPublishedScoreV3V2;
  /** Nota V4 parcial (DIC40D) ya calculada por el compositor. Ausente: el informe no lleva `scoreV4`. */
  scoreV4?: PublicAuditPublishedScoreV4V2;
  /** Nota propia de la dimensión de seguridad. Ausente: el informe no lleva `securityDimension`. */
  securityDimension?: PublicAuditPublishedSecurityDimensionV1;
  /** Rúbrica con la que se calcula y se escribe el informe. Ausente: V2. La V3 solo la pide el productor con Seguridad. */
  rubricVersion?: "public-audit-rubric-v3";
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
    const rubricVersion = input.rubricVersion ?? "public-audit-rubric-v2";
    const rubric = rubricVersion === "public-audit-rubric-v3" ? deriveRubricV3(input) : deriveRubricV2(input);
    const candidate = {
      policyVersion: "public-audit-published-report-v2",
      reportId: input.reportId,
      runId: run.runId,
      hostname: run.hostname,
      finalHostname: run.finalHostname,
      finalScheme: run.finalScheme,
      profileVersion: run.profileVersion,
      deterministicRulesVersion: run.deterministicRulesVersion,
      rubricVersion,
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
      score: rubric.score === null
        ? { policyVersion: "public-audit-score-v2", rubricVersion,
          state: "not_evaluable", value: null, reasonCodes: ["essential_observation_incomplete"], severityCaps: rubric.severityCaps }
        : { policyVersion: "public-audit-score-v2", rubricVersion,
          state: "scored", value: rubric.score, reasonCodes: [], severityCaps: rubric.severityCaps },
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
      ...(input.scoreV3 === undefined ? {} : { scoreV3: input.scoreV3 }),
      ...(input.scoreV4 === undefined ? {} : { scoreV4: input.scoreV4 }),
      ...(input.securityDimension === undefined ? {} : { securityDimension: input.securityDimension }),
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

/** Rúbrica V2 del informe. Pura: el compositor la reutiliza para repartir penalizaciones por dimensión (T5c). */
export function deriveRubricV2(input: Pick<PublicAuditReportAssemblerV2Input, "run" | "findings" | "factGroups" | "evidence" | "sources">) {
  return calculatePublicAuditRubricV2(rubricInputOf(input));
}

/** Rúbrica V3 (penalización compartida solo entre hechos idénticos) con la misma entrada que la V2. */
export function deriveRubricV3(input: Pick<PublicAuditReportAssemblerV2Input, "run" | "findings" | "factGroups" | "evidence" | "sources">) {
  return calculatePublicAuditRubricV3(rubricInputOf(input));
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
