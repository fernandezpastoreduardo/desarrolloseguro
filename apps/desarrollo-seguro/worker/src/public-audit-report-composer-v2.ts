import type {
  PublicAuditModelAdvisoryV2,
  PublicAuditFindingV1,
  PublicAuditFactGroupV2,
  PublicAuditSourceV1,
  PublicAuditPublishedLegalConsequenceV1,
  PublicAuditRequestedUrl404AdmissionContextV1,
  PublicAuditCausalValidationV1,
  PublicAuditPublishedReportV2,
  PublicAuditPublishedLegitimateInterestOptionsV2,
  PublicAuditPerformanceMeasurementV1,
  PublicAuditPublishedEvidenceV1,
} from "@desarrolloseguro/core";
import { evaluatePublicAuditTlsTechnicalCapV1 } from "@desarrolloseguro/core";
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import {
  assemblePublicAuditReportV2,
  deriveRubricV2,
} from "./public-audit-report-assembler-v2.js";
import { performanceEvidenceOf } from "./public-audit-v2-performance-evidence.js";
import type { PublicAuditRunComposerV2Result } from "./public-audit-run-composer-v2.js";
import {
  resolvePublicAuditScoreV3ForReport,
  type PublicAuditScoreV3PublicationOption,
} from "./public-audit-v2-score-v3-publication.js";
import { buildPublicAuditScoreV3PublicationSource } from "./public-audit-v2-score-v3-source.js";

const INPUT_KEYS = [
  "runComposition", "reportId", "findings", "modelAdvisories", "factGroups", "sources", "legalConsequences",
  "diagnostics", "limitations", "summaryCode",
];
/** Campos opcionales de la entrada: ausentes, el informe no cambia. */
const OPTIONAL_INPUT_KEYS = [
  "legitimateInterestOptions", "performanceMeasurements", "consentStage", "scoreV3", "nonExemptCookiesBeforeChoice",
  "scoreObservationComplete",
];

export type PublicAuditReportComposerV2Input = {
  runComposition: PublicAuditRunComposerV2Result;
  reportId: string;
  findings: PublicAuditFindingV1[];
  modelAdvisories: PublicAuditModelAdvisoryV2[];
  factGroups: PublicAuditFactGroupV2[];
  sources: PublicAuditSourceV1[];
  legalConsequences: PublicAuditPublishedLegalConsequenceV1[];
  diagnostics: unknown;
  limitations: unknown;
  summaryCode: "audit_complete" | "audit_incomplete" | "accredited_findings" | "confirmed_legal_violation";
  /** Hecho inicial de opciones LI (F0). Ausente si no es publicable. */
  legitimateInterestOptions?: PublicAuditPublishedLegitimateInterestOptionsV2;
  /** Filas de rendimiento (una por perfil). Ausentes, el informe y su evidencia no cambian. */
  performanceMeasurements?: PublicAuditPerformanceMeasurementV1[];
  /** Etapa de consentimiento publicable (T5c). Ausente con la bandera apagada: el informe no cambia. */
  consentStage?: PublicAuditPublishedConsentStageV2;
  /** Nota V3 (T5b): ausente o apagada, el informe no lleva `scoreV3` y su nota vigente es la V2. */
  scoreV3?: PublicAuditScoreV3PublicationOption;
  /** Señal interna de la etapa de ausencia (spec T5c). No se publica en el informe. */
  nonExemptCookiesBeforeChoice?: boolean | null;
  /**
   * Consentimiento «no concluyente» con nota provisional (CAP4): la nota V3 usa la observación esencial como completa.
   * Solo afecta a `scoreV3`; `run` y la nota V2 no cambian. Ausente o `false`: el criterio de siempre.
   */
  scoreObservationComplete?: boolean;
};

export type PublicAuditReportComposerV2Result = {
  run: PublicAuditRunComposerV2Result["run"];
  report: PublicAuditPublishedReportV2;
};

/** Composes ReportV2 from one Run composition and its exact correlated evidence and FactsV2. */
export function composePublicAuditReportV2(
  input: PublicAuditReportComposerV2Input,
  causalValidation: PublicAuditCausalValidationV1,
  requestedUrl404Context?: PublicAuditRequestedUrl404AdmissionContextV1,
): PublicAuditReportComposerV2Result {
  try {
    if (!isRecord(input) || !hasExactKeys(input, INPUT_KEYS, OPTIONAL_INPUT_KEYS) || !isRecord(input.runComposition) ||
        !hasExactKeys(input.runComposition, [
          "run", "captureFacts", "evidence", "recipientObservationStatus", "dataFlows",
        ]) || input.runComposition.recipientObservationStatus !== "unknown" ||
        !Array.isArray(input.runComposition.dataFlows) || input.runComposition.dataFlows.length !== 0) invalid();
    const composition = input.runComposition;
    const evidence = input.performanceMeasurements === undefined
      ? composition.evidence
      : [...composition.evidence, ...performanceEvidenceOf(input.performanceMeasurements)];
    const scoreEssential = scoreEssentialObservationOf(input, composition);
    const scoreV3 = resolvePublicAuditScoreV3ForReport(
      scoreV3OptionFor(input, composition, evidence),
      scoreEssential,
    );
    const report = assemblePublicAuditReportV2({
      reportId: input.reportId,
      run: composition.run,
      findings: input.findings,
      modelAdvisories: input.modelAdvisories,
      factGroups: input.factGroups,
      sources: input.sources,
      evidence,
      recipientObservationStatus: composition.recipientObservationStatus,
      dataFlows: composition.dataFlows,
      legalConsequences: input.legalConsequences,
      diagnostics: input.diagnostics,
      limitations: input.limitations,
      summaryCode: input.summaryCode,
      facts: composition.captureFacts,
      ...(input.legitimateInterestOptions === undefined ? {} : { legitimateInterestOptions: input.legitimateInterestOptions }),
      ...(input.performanceMeasurements === undefined ? {} : { performanceMeasurements: input.performanceMeasurements }),
      ...(input.consentStage === undefined ? {} : { consentStage: input.consentStage }),
      ...(scoreV3 === undefined ? {} : { scoreV3 }),
    }, causalValidation, requestedUrl404Context);
    return { run: composition.run, report };
  } catch (error) {
    throw new Error("public_audit_report_composer_v2_invalid", { cause: error });
  }
}

/**
 * Opción V3 que recibe la publicación. Con la bandera encendida, observación completa y sin fuente explícita, la entrada
 * se construye desde la rúbrica del propio informe (T5c). Con observación no completa la opción pasa tal cual: la
 * publicación decide `essential_observation_incomplete` sin construir nada.
 */
function scoreV3OptionFor(
  input: PublicAuditReportComposerV2Input,
  composition: PublicAuditRunComposerV2Result,
  evidence: PublicAuditPublishedEvidenceV1[],
): PublicAuditScoreV3PublicationOption | undefined {
  const option = input.scoreV3;
  if (option === undefined || !option.enabled || option.source !== undefined ||
      scoreEssentialObservationOf(input, composition) !== "complete") {
    return option;
  }
  const rubric = deriveRubricV2({
    run: composition.run,
    findings: input.findings,
    factGroups: input.factGroups,
    evidence,
    sources: input.sources,
  });
  return {
    enabled: true,
    ...(option.publishDimensions === undefined ? {} : { publishDimensions: option.publishDimensions }),
    source: buildPublicAuditScoreV3PublicationSource({
      factGroups: input.factGroups,
      rubricGroups: rubric.groups,
      findings: input.findings,
      tlsCapEligibleFindingIds: (input.findings ?? [])
        .filter((finding) => evaluatePublicAuditTlsTechnicalCapV1(composition.run, finding).applies)
        .map((finding) => finding.findingId),
      ...(input.performanceMeasurements === undefined ? {} : { performanceMeasurements: input.performanceMeasurements }),
      ...(input.consentStage === undefined ? {} : { consentStage: input.consentStage.status }),
      ...(input.nonExemptCookiesBeforeChoice === undefined ? {} : { nonExemptCookiesBeforeChoice: input.nonExemptCookiesBeforeChoice }),
    }),
  };
}

/**
 * Observación esencial con la que se calcula la nota V3. Es la del `run`, salvo el consentimiento «no concluyente» con nota
 * provisional (CAP4), que cuenta como completa para la nota.
 */
function scoreEssentialObservationOf(
  input: PublicAuditReportComposerV2Input,
  composition: PublicAuditRunComposerV2Result,
): "complete" | "incomplete" | "failed" {
  return input.scoreObservationComplete === true ? "complete" : composition.run.coverage.essentialObservationStatus;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[], optional: readonly string[] = []): boolean {
  const actual = Reflect.ownKeys(value);
  return actual.every((key) => typeof key === "string" && (keys.includes(key) || optional.includes(key))) &&
    keys.every((key) => Object.hasOwn(value, key));
}

function invalid(): never {
  throw new Error("public_audit_report_composer_v2_invalid");
}
