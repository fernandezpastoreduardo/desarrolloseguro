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
  deriveRubricV2,
} from "./public-audit-report-assembler-v2.js";
import { performanceEvidenceOf } from "./public-audit-v2-performance-evidence.js";
import type { PublicAuditRunComposerV2Result } from "./public-audit-run-composer-v2.js";
import {
  resolvePublicAuditScoreV3ForReport,
  type PublicAuditScoreV3PublicationOption,
  type PublicAuditScoreV3PublicationSource,
} from "./public-audit-v2-score-v3-publication.js";
import { buildPublicAuditV2ScoreV3Input } from "./public-audit-v2-score-v3-adapter.js";
import { publishPublicAuditScoreV4 } from "./public-audit-v4-partial-score-publication.js";
import type { PublicAuditPublishedScoreV4V2 } from "@desarrolloseguro/core/public-audit-published-score-v4-v2";
import { buildPublishedSecurityDimensionV2 } from "./public-audit-v2-security-dimension-publication.js";
import { buildPublicAuditScoreV3PublicationSource } from "./public-audit-v2-score-v3-source.js";
import { measurePrivacyLegalControlsV3 } from "./public-audit-privacy-legal-control-measurement-v3.js";
import type { PublicAuditPublishedScoreV3V2 } from "@desarrolloseguro/core/public-audit-published-score-v3-v2";
import { evaluatePublicAuditSecurityDimensionV1 } from "@desarrolloseguro/core/public-audit-security-dimension-v1";
import { projectSecurityDimensionFactsV2 } from "./public-audit-security-dimension-facts-v2.js";
import { publishPublicAuditScoreV3Security, securityDimensionStateOf } from "./public-audit-v3-security-producer.js";

const INPUT_KEYS = [
  "runComposition", "reportId", "findings", "modelAdvisories", "factGroups", "sources", "legalConsequences",
  "diagnostics", "limitations", "summaryCode",
];
/** Campos opcionales de la entrada: ausentes, el informe no cambia. */
const OPTIONAL_INPUT_KEYS = [
  "legitimateInterestOptions", "performanceMeasurements", "accessibilityMeasurements", "consentStage", "consentNotice", "scoreV3", "nonExemptCookiesBeforeChoice", "afterRejectObserved",
  "securityDimension",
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
  /** Filas de la medición de accesibilidad (ACC1), una por perfil. Sin evidencia propia. Ausentes, el informe no cambia. */
  accessibilityMeasurements?: PublicAuditAccessibilityMeasurementV1[];
  /** Etapa de consentimiento publicable (T5c). Ausente con la bandera apagada: el informe no cambia. */
  consentStage?: PublicAuditPublishedConsentStageV2;
  consentNotice?: PublicAuditPublishedConsentNoticeV2;
  /** Nota V3 (T5b): ausente o apagada, el informe no lleva `scoreV3` y su nota vigente es la V2. */
  scoreV3?: PublicAuditScoreV3PublicationOption;
  /** Señal interna de la etapa de ausencia (spec T5c). No se publica en el informe. */
  nonExemptCookiesBeforeChoice?: boolean | null;
  /** Bandera de la dimensión de seguridad. Ausente o `false`, el informe no cambia. */
  securityDimension?: boolean;
  /** La observación posterior al rechazo se obtuvo. Ausente o `false`: los controles posteriores no se evaluaron. */
  afterRejectObserved?: boolean;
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
    const securityScoreV3 = securityScoreV3For(input, composition, evidence);
    const scoreV3 = securityScoreV3 ?? resolvePublicAuditScoreV3ForReport(
      scoreV3OptionFor(input, composition, evidence),
      composition.run.coverage.essentialObservationStatus,
    );
    const scoreV4 = scoreV4For(input, composition, evidence);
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
      ...(input.legitimateInterestOptions === undefined ? {} : { legitimateInterestOptions: input.legitimateInterestOptions }),
      ...(input.performanceMeasurements === undefined ? {} : { performanceMeasurements: input.performanceMeasurements }),
      ...(input.accessibilityMeasurements === undefined ? {} : { accessibilityMeasurements: input.accessibilityMeasurements }),
      ...(input.consentStage === undefined ? {} : { consentStage: input.consentStage }),
      ...(input.consentNotice === undefined ? {} : { consentNotice: input.consentNotice }),
      ...(scoreV3 === undefined ? {} : { scoreV3 }),
      ...(scoreV4 === undefined ? {} : { scoreV4 }),
      // La nota con Seguridad se escribe con la rúbrica V3: el lector decide por ella si Seguridad cuenta en la global.
      ...(securityScoreV3 === undefined ? {} : { rubricVersion: "public-audit-rubric-v3" as const }),
      ...(securityDimension === undefined ? {} : { securityDimension }),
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
      composition.run.coverage.essentialObservationStatus !== "complete") {
    return option;
  }
  return {
    enabled: true,
    ...(option.publishDimensions === undefined ? {} : { publishDimensions: option.publishDimensions }),
    source: scoreV3SourceFor(input, composition, evidence),
  };
}

/** Entrada de la V3 construida desde el propio informe (T5c). Compartida por la nota V3 y la nota V4 parcial (DIC40D). */
function scoreV3SourceFor(
  input: PublicAuditReportComposerV2Input,
  composition: PublicAuditRunComposerV2Result,
  evidence: PublicAuditPublishedEvidenceV1[],
): PublicAuditScoreV3PublicationSource {
  const rubric = deriveRubricV2({
    run: composition.run,
    findings: input.findings,
    factGroups: input.factGroups,
    evidence,
    sources: input.sources,
  });
  return buildPublicAuditScoreV3PublicationSource({
    factGroups: input.factGroups,
    rubricGroups: rubric.groups,
    findings: input.findings,
    tlsCapEligibleFindingIds: (input.findings ?? [])
      .filter((finding) => evaluatePublicAuditTlsTechnicalCapV1(composition.run, finding).applies)
      .map((finding) => finding.findingId),
    ...(input.performanceMeasurements === undefined ? {} : { performanceMeasurements: input.performanceMeasurements }),
    ...(input.consentStage === undefined
      ? {}
      : { consentStage: input.consentStage.status, consentStageMotive: input.consentStage.motive }),
    ...(input.nonExemptCookiesBeforeChoice === undefined ? {} : { nonExemptCookiesBeforeChoice: input.nonExemptCookiesBeforeChoice }),
    ...(input.afterRejectObserved === undefined ? {} : { afterRejectObserved: input.afterRejectObserved }),
  });
}

/**
 * DIC40D: nota parcial V4, bloque hermano de `scoreV3`. Solo con la opción `partialScoreV4`; sin ella devuelve `undefined`
 * y el informe no cambia. Usa las mismas dimensiones y etapas que la V3 y añade Seguridad (no evaluada sin su bandera).
 */
function scoreV4For(
  input: PublicAuditReportComposerV2Input,
  composition: PublicAuditRunComposerV2Result,
  evidence: PublicAuditPublishedEvidenceV1[],
): PublicAuditPublishedScoreV4V2 | undefined {
  const option = input.scoreV3;
  if (option === undefined || option.partialScoreV4 !== true) return undefined;
  const observation = composition.run.coverage.essentialObservationStatus;
  if (observation === "failed") return publishPublicAuditScoreV4({ essentialObservation: "failed" });
  const v3Input = buildPublicAuditV2ScoreV3Input({
    ...scoreV3SourceFor(input, composition, evidence),
    essentialObservation: observation,
  });
  const security = input.securityDimension === true
    ? securityDimensionStateOf(evaluatePublicAuditSecurityDimensionV1(
      projectSecurityDimensionFactsV2({ evidence: composition.run.deterministicMeasurements.evidence }),
      true,
    ))
    : { status: "not_evaluated" as const };
  return publishPublicAuditScoreV4({
    essentialObservation: observation,
    source: {
      dimensions: { ...v3Input.dimensions, security },
      stages: v3Input.stages,
      activeFindings: v3Input.activeFindings,
    },
  });
}

/**
 * SEC4W-2: nota V3 con Seguridad. Solo con la opción `securityScore`, observación completa y entrada construida; en
 * cualquier otro caso devuelve `undefined` y el bloque es el de siempre. Con la dimensión de seguridad apagada,
 * Seguridad queda no evaluada (informe provisional), nunca como cero.
 */
function securityScoreV3For(
  input: PublicAuditReportComposerV2Input,
  composition: PublicAuditRunComposerV2Result,
  evidence: PublicAuditPublishedEvidenceV1[],
): PublicAuditPublishedScoreV3V2 | undefined {
  const option = input.scoreV3;
  if (option === undefined || !option.enabled || option.securityScore !== true ||
      composition.run.coverage.essentialObservationStatus !== "complete") {
    return undefined;
  }
  const sourceOption = scoreV3OptionFor(input, composition, evidence);
  if (sourceOption === undefined || !sourceOption.enabled || sourceOption.source === undefined) return undefined;
  const evaluation = input.securityDimension === true
    ? evaluatePublicAuditSecurityDimensionV1(
      projectSecurityDimensionFactsV2({ evidence: composition.run.deterministicMeasurements.evidence, facts: composition.captureFacts }),
      true,
    )
    : undefined;
  const nonExempt = input.nonExemptCookiesBeforeChoice ?? null;
  // SEC4W-7: el tope L1 (39 o 50) ya lo decide la fuente con la misma etapa y señal que recibe esta ruta.
  const published = publishPublicAuditScoreV3Security({
    essentialObservation: "complete",
    dimensions: sourceOption.source.dimensions,
    activeFindings: sourceOption.source.activeFindings,
    security: evaluation === undefined ? { status: "not_evaluated" } : securityDimensionStateOf(evaluation),
    // Sin certificado acreditado (tlsCap null) no hay tope TLS; con Seguridad no evaluada, la decisión es desconocida.
    securityTlsCapApplies: evaluation === undefined ? null : evaluation.tlsCap?.applies ?? false,
    // Etapa de consentimiento «no aplica» (sin tecnologías sujetas a consentimiento ni mecanismo): no hay rechazo cuyo
    // identificador medir, así que P3 no aplica (dictamen 37 §8). Con cualquier otra etapa, P3 cuenta como pendiente.
    controlsNotApplicable: input.consentStage?.status === "not_applicable" ? ["P3"] : [],
    controls: measurePrivacyLegalControlsV3({
      evidence,
      facts: composition.captureFacts,
      nonExemptCookiesBeforeChoice: nonExempt,
    }),
  });
  // Igual que la ruta sin Seguridad: con `publishDimensions`, las tres dimensiones previas se publican tal cual.
  return option.publishDimensions === true ? { ...published, dimensions: sourceOption.source.dimensions } : published;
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
