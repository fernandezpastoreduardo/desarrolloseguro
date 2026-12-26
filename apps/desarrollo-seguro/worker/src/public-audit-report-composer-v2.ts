import type { PublicAuditPublishedBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import type { PublishedConsentClickV2 } from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
import { publicAuditSingleScoreSubstituteInputsV1 } from "@desarrolloseguro/core/public-audit-published-single-score-v1";
import {
  publicAuditConsentChoiceRejectionReproducedV2,
  type PublicAuditPublishedConsentChoiceV2,
} from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
import type { PublicAuditPublishedClarityBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-clarity-before-choice-v1";
import { clarityP5VerdictV1 } from "@desarrolloseguro/core/public-audit-clarity-before-choice-v1";
import {
  accreditsVisualAbsenceV1,
  type PublicAuditVisualAbsenceEvidenceV1,
} from "@desarrolloseguro/core/public-audit-visual-evidence-v1";
import type { PublicAuditTransparencyMeasurementV1 } from "@desarrolloseguro/core";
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
  PublicAuditAccessibilityMeasurementV1,
  PublicAuditPublishedEvidenceV1,
} from "@desarrolloseguro/core";
import { evaluatePublicAuditTlsTechnicalCapV1 } from "@desarrolloseguro/core";
import type { PublicAuditPublishedConsentNoticeV2 } from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import {
  assemblePublicAuditReportV2,
  type PublicAuditReportScoreSignalsV2,
} from "./public-audit-report-assembler-v2.js";
import { performanceEvidenceOf } from "./public-audit-v2-performance-evidence.js";
import type { PublicAuditRunComposerV2Result } from "./public-audit-run-composer-v2.js";
import { buildPublishedSecurityDimensionV2, SECURITY_DIMENSION_FAILURE_EVENT_V2 } from "./public-audit-v2-security-dimension-publication.js";
import { measurePrivacyLegalControlsV3 } from "./public-audit-privacy-legal-control-measurement-v3.js";
import { evaluatePublicAuditSecurityDimensionV1 } from "@desarrolloseguro/core/public-audit-security-dimension-v1";
import { projectSecurityDimensionFactsV2 } from "./public-audit-security-dimension-facts-v2.js";

const INPUT_KEYS = [
  "runComposition", "reportId", "findings", "modelAdvisories", "factGroups", "sources", "legalConsequences",
  "diagnostics", "limitations", "summaryCode",
];
/** Campos opcionales de la entrada: ausentes, el informe no cambia. */
const OPTIONAL_INPUT_KEYS = [
  "legitimateInterestOptions", "performanceMeasurements", "accessibilityMeasurements", "consentStage", "consentNotice", "consentChoice", "consentClicks", "nonExemptCookiesBeforeChoice", "afterRejectObserved",
  "installedBeforeChoiceWithheld", "noticeOrderDiscordantBefore", "clarityBeforeChoice", "beforeChoiceConnections",
  "securityDimension", "visualAbsenceEvidence", "transparencyMeasurement", "pageLoadCauseCode",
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
  /** Transparencia, peso cero: no entra en la nota ni en la evidencia. */
  transparencyMeasurement?: PublicAuditTransparencyMeasurementV1;
  /** La carga de la portada agotó la espera. No interviene en la nota. */
  pageLoadCauseCode?: "page_load_incomplete";
  /** Filas de la medición de accesibilidad (ACC1), una por perfil. Sin evidencia propia. Ausentes, el informe no cambia. */
  accessibilityMeasurements?: PublicAuditAccessibilityMeasurementV1[];
  /** Etapa de consentimiento publicable (T5c). Ausente con la bandera apagada: el informe no cambia. */
  consentStage?: PublicAuditPublishedConsentStageV2;
  consentNotice?: PublicAuditPublishedConsentNoticeV2;
  consentChoice?: PublicAuditPublishedConsentChoiceV2;
  consentClicks?: PublishedConsentClickV2[];
  /** Evidencia visual de las dos cargas (spec `public-audit-v2-visual-evidence.md`). */
  visualAbsenceEvidence?: PublicAuditVisualAbsenceEvidenceV1;
  /** Señal interna de la etapa de ausencia (spec T5c). No se publica en el informe. */
  nonExemptCookiesBeforeChoice?: boolean | null;
  /** Bandera de la dimensión de seguridad. Ausente o `false`, el informe no cambia. */
  securityDimension?: boolean;
  /** La observación posterior al rechazo se obtuvo. Ausente o `false`: los controles posteriores no se evaluaron. */
  afterRejectObserved?: boolean;
  /** Hubo instalación previa a la elección que no se publica como hallazgo (dictamen 44). */
  installedBeforeChoiceWithheld?: boolean;
  noticeOrderDiscordantBefore?: boolean;
  /** Lo leído de Microsoft Clarity en las cargas limpias (dictamen 49). Ausente: ninguna carga lo vio. */
  clarityBeforeChoice?: PublicAuditPublishedClarityBeforeChoiceV1;
  beforeChoiceConnections?: PublicAuditPublishedBeforeChoiceV1;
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
    const securityDimension = input.securityDimension === true
      ? buildPublishedSecurityDimensionV2(composition.run, composition.captureFacts)
      : undefined;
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
      scoreSignals: scoreSignalsFor(input, composition, evidence),
      ...(input.legitimateInterestOptions === undefined ? {} : { legitimateInterestOptions: input.legitimateInterestOptions }),
      ...(input.performanceMeasurements === undefined ? {} : { performanceMeasurements: input.performanceMeasurements }),
      ...(input.accessibilityMeasurements === undefined ? {} : { accessibilityMeasurements: input.accessibilityMeasurements }),
      ...(input.consentStage === undefined ? {} : { consentStage: input.consentStage }),
      ...(input.consentNotice === undefined ? {} : { consentNotice: input.consentNotice }),
      ...(input.consentChoice === undefined ? {} : { consentChoice: input.consentChoice }),
      ...(input.consentClicks === undefined ? {} : { consentClicks: input.consentClicks }),
      ...(securityDimension === undefined ? {} : { securityDimension }),
      ...(input.visualAbsenceEvidence === undefined ? {} : { visualAbsenceEvidence: input.visualAbsenceEvidence }),
      ...(input.transparencyMeasurement === undefined ? {} : { transparencyMeasurement: input.transparencyMeasurement }),
      ...(input.clarityBeforeChoice === undefined ? {} : { clarityBeforeChoice: input.clarityBeforeChoice }),
      ...(input.beforeChoiceConnections === undefined ? {} : { beforeChoiceConnections: input.beforeChoiceConnections }),
      ...(input.pageLoadCauseCode === undefined ? {} : { pageLoadCauseCode: input.pageLoadCauseCode }),
    }, causalValidation, requestedUrl404Context);
    return { run: composition.run, report };
  } catch (error) {
    throw new Error("public_audit_report_composer_v2_invalid", { cause: error });
  }
}

/** Un fallo de la dimensión nunca tumba el análisis: C1 a C6 quedan sin evaluar y se registra el evento cerrado. */
function securityOf(composition: PublicAuditRunComposerV2Result) {
  try {
    return evaluatePublicAuditSecurityDimensionV1(
      projectSecurityDimensionFactsV2({ evidence: composition.run.deterministicMeasurements.evidence, facts: composition.captureFacts }),
      true,
    );
  } catch {
    process.stderr.write(`${JSON.stringify({ event: SECURITY_DIMENSION_FAILURE_EVENT_V2 })}\n`);
    return undefined;
  }
}

/** Lo observado que necesita la lista de controles: medición de P/L, rechazo, Seguridad y certificados elegibles. */
function scoreSignalsFor(
  input: PublicAuditReportComposerV2Input,
  composition: PublicAuditRunComposerV2Result,
  evidence: PublicAuditPublishedEvidenceV1[],
): PublicAuditReportScoreSignalsV2 {
  const nonExemptCookiesBeforeChoice = input.nonExemptCookiesBeforeChoice ?? null;
  const security = input.securityDimension === true ? securityOf(composition) : undefined;
  const substitute = publicAuditSingleScoreSubstituteInputsV1(input.consentChoice, input.consentNotice);
  return {
    measured: measurePrivacyLegalControlsV3({ evidence, facts: composition.captureFacts, nonExemptCookiesBeforeChoice }),
    afterRejectObserved: input.afterRejectObserved === true,
    ...(input.installedBeforeChoiceWithheld === true ? { installedBeforeChoiceWithheld: true } : {}),
    ...(input.noticeOrderDiscordantBefore === true ? { noticeOrderDiscordantBefore: true } : {}),
    clarity: clarityP5VerdictV1(input.clarityBeforeChoice, evidence),
    beforeChoice: {
      ...(input.beforeChoiceConnections === undefined ? {} : { published: input.beforeChoiceConnections }),
      evidence,
    },
    // Imagen de cada carga, sin capas equivalentes y sin controles localizados (dictamen 44 §3).
    noticeVisualEvidencePerLoad: input.consentStage?.motive !== "consent_control_located" &&
      accreditsVisualAbsenceV1(input.visualAbsenceEvidence),
    concordantRejections: publicAuditConsentChoiceRejectionReproducedV2(input.consentChoice) ? 2
      : input.afterRejectObserved === true ? 1 : 0,
    // Entradas de L4: las dos cargas del sustituto y qué excluye (REJ2). Nadie abre «Configurar» todavía.
    substituteLoads: substitute.substituteLoads,
    substituteCountedInL2: substitute.substituteCountedInL2,
    rejectBehindConfigure: false,
    substituteExclusionExplained: substitute.substituteExclusionExplained,
    substituteExclusionScope: substitute.substituteExclusionScope,
    nonExemptCookiesBeforeChoice,
    ...(security === undefined ? {} : { security }),
    tlsCapEligibleFindingIds: (input.findings ?? [])
      .filter((finding) => evaluatePublicAuditTlsTechnicalCapV1(composition.run, finding).applies)
      .map((finding) => finding.findingId),
  };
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
