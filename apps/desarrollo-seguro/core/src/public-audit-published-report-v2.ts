import type { PublicAuditPublishedBeforeChoiceV1 } from "./public-audit-before-choice-published-v1.js";
import {
  parsePublicAuditPublishedReportV1,
  type PublicAuditPublishedReportV1,
} from "./public-audit-published-report-v1.js";
import {
  parseOptionalPublishedConsentChoiceV2, parseOptionalPublishedConsentClicksV2,
  type PublishedConsentClickV2,
  type PublicAuditPublishedConsentChoiceV2,
} from "./public-audit-published-consent-choice-v2.js";
import type { PublicAuditPublishedLegalConsequenceV1 } from "./public-audit-published-report-legal-v1.js";
import { PUBLIC_AUDIT_HEADERS_OBSERVATION_CAUSES_V2 } from "./public-audit-observation-causes-v2.js";
import { parsePublicAuditDiagnosticsV1, type PublicAuditDiagnosticsV1 } from "./public-audit-diagnostics-v1.js";
import { isPublicAuditHeaderPresenceV1, PUBLIC_AUDIT_HEADER_PRESENCE_KEYS_V1 } from "./public-audit-header-presence-v1.js";
import { PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOL_FIELDS_V1 } from "./public-audit-tls-obsolete-protocols-v1.js";
import {
  PUBLIC_AUDIT_TRANSPORT_HTTP_HOMEPAGE_KIND_V2,
  parseTransportHttpHomepageEvidenceV2,
} from "./public-audit-transport-http-homepage-v2.js";
import {
  PUBLIC_AUDIT_TRANSPORT_HSTS_POLICY_KIND_V2,
  parseTransportHstsPolicyEvidenceV2,
} from "./public-audit-transport-hsts-policy-v2.js";
import type {
  PublicAuditPublishedDataFlowV1,
  PublicAuditPublishedEvidenceV1,
} from "./public-audit-published-report-evidence-v1.js";
import { parsePublicAuditFindingsV1, type PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import { calculatePublicAuditRubricV1 } from "./public-audit-rubric-v1.js";
import {
  calculatePublicAuditRubricV2,
  type PublicAuditRubricInputV2,
  type PublicAuditRubricResultV2,
} from "./public-audit-rubric-v2.js";
import {
  calculatePublicAuditRubricV3,
  PUBLIC_AUDIT_RUBRIC_VERSION_V3,
  PUBLIC_AUDIT_SUPPORTED_RUBRIC_VERSIONS_V2_V3,
  type PublicAuditRubricResultV3,
} from "./public-audit-rubric-v3.js";

/**
 * Despacha por `rubricVersion` (SEC4P, reutiliza PL1): cada informe se recalcula solo con la versión que lleva escrita.
 * Un informe publicado con V2 nunca se recalcula con V3 ni al revés. La V4 (nota única) solo recalcula grupos.
 */
function calculateRubricForVersion(
  version: PublicAuditSupportedReportRubricVersion,
  input: PublicAuditRubricInputV2,
): PublicAuditRubricResultV2 | PublicAuditRubricResultV3 | PublicAuditRubricResultV4 {
  if (isPublicAuditSingleScoreRubricVersion(version)) {
    return { rubricVersion: version, groups: calculatePublicAuditRubricV2(input).groups };
  }
  return version === PUBLIC_AUDIT_RUBRIC_VERSION_V3 ? calculatePublicAuditRubricV3(input) : calculatePublicAuditRubricV2(input);
}

const PUBLIC_AUDIT_SUPPORTED_REPORT_RUBRIC_VERSIONS = [
  ...PUBLIC_AUDIT_SUPPORTED_RUBRIC_VERSIONS_V2_V3, PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION_V4,
  PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION,
] as const;
type PublicAuditSupportedReportRubricVersion = (typeof PUBLIC_AUDIT_SUPPORTED_REPORT_RUBRIC_VERSIONS)[number];

function isSingleScoreRubric(
  rubric: PublicAuditRubricResultV2 | PublicAuditRubricResultV3 | PublicAuditRubricResultV4,
): rubric is PublicAuditRubricResultV4 {
  return isPublicAuditSingleScoreRubricVersion(rubric.rubricVersion);
}

/**
 * La cifra del informe. V2 y V3: su nota de rúbrica, como siempre. V4: la nota única; un informe V4 no admite ninguna
 * otra cifra global (`scoreV3`, `scoreV4`).
 */
function parseScoreForRubric(
  input: Record<string, unknown>,
  rubric: PublicAuditRubricResultV2 | PublicAuditRubricResultV3 | PublicAuditRubricResultV4,
  report: {
    essentialObservation: "complete" | "incomplete" | "failed";
    factGroups: readonly PublicAuditFactGroupV2[];
    findings: readonly { findingId: string; status: string; findingCode?: string }[];
    evidenceRefs: readonly string[];
    evidence: readonly unknown[];
  },
): PublicAuditScoreV2 | PublicAuditPublishedSingleScoreV1 {
  // El dato de Clarity solo existe en la rúbrica que tiene el control P5.
  if (rubric.rubricVersion !== PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION && Object.hasOwn(input, "clarityBeforeChoice")) invalid();
  if (rubric.rubricVersion !== PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION && Object.hasOwn(input, "beforeChoiceConnections")) invalid();
  if (isSingleScoreRubric(rubric)) {
    if (Object.hasOwn(input, "scoreV3") || Object.hasOwn(input, "scoreV4")) invalid();
    const stage = parseOptionalPublishedConsentStageV2(input).consentStage;
    const performance = optionalPerformanceMeasurements(input, report.evidenceRefs).performanceMeasurements;
    const notice = parseOptionalPublishedConsentNoticeV2(input).consentNotice;
    const choice = parseOptionalPublishedConsentChoiceV2(input).consentChoice;
    const clicks = parseOptionalPublishedConsentClicksV2(input).consentClicks;
    const clarity = parseOptionalPublishedClarityBeforeChoiceV1(input).clarityBeforeChoice;
    return parsePublicAuditPublishedSingleScoreV1(input.score, {
      rubricVersion: rubric.rubricVersion,
      ...(rubric.rubricVersion === PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION
        ? {
          clarity: clarityP5VerdictV1(clarity, report.evidence,
            beforeChoiceCoveredKeysV1(report.factGroups, rubric.groups, report.evidence)),
          beforeChoice: beforeChoiceVerdictsV1(parseOptionalPublishedBeforeChoiceV1(input).beforeChoiceConnections,
            beforeChoiceCoveredKeysV1(report.factGroups, rubric.groups, report.evidence)),
        } : {}),
      ...(choice === undefined ? {} : { consentChoice: choice }),
      ...(clicks === undefined ? {} : { consentClicks: clicks }),
      ...(notice === undefined ? {} : { consentNotice: notice }),
      essentialObservation: report.essentialObservation,
      consentStageStatus: stage?.status,
      factGroups: report.factGroups,
      rubricGroups: rubric.groups,
      findings: report.findings,
      ...(performance === undefined ? {} : { performanceMeasurements: performance }),
    });
  }
  const score = parsePublicAuditScoreV2(input.score, report.essentialObservation, rubric.groups);
  if (score.rubricVersion !== rubric.rubricVersion || score.value !== rubric.score ||
      (score.state === "scored") !== (rubric.score !== null) ||
      score.state === "not_evaluable" && rubric.reasonCode !== "essential_observation_incomplete") invalid();
  return score;
}
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import type { PublicAuditFactGroupV2 } from "./public-audit-fact-groups-v2.js";
import { parsePublicAuditFactGroupsV2 } from "./public-audit-fact-groups-v2.js";
import {
  parsePublicAuditScoreV2,
  type PublicAuditScoreV2,
} from "./public-audit-score-v2.js";
import type { PublicAuditSourceV1 } from "./public-audit-source-registry-v1.js";
import {
  parsePublicAuditPublishedSingleScoreV1,
  type PublicAuditPublishedSingleScoreV1,
  type PublicAuditRubricResultV4,
} from "./public-audit-published-single-score-v1.js";
import {
  isPublicAuditSingleScoreRubricVersion,
  PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION,
  PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION_V4,
} from "./public-audit-single-score-v1.js";
import {
  beforeChoiceCoveredKeysV1,
  beforeChoiceVerdictsV1,
  parseOptionalPublishedBeforeChoiceV1,
} from "./public-audit-before-choice-published-v1.js";
import {
  clarityP5VerdictV1,
  parseOptionalPublishedClarityBeforeChoiceV1,
  type PublicAuditPublishedClarityBeforeChoiceV1,
} from "./public-audit-clarity-before-choice-v1.js";
import type { PublicAuditNavigationEventsV1 } from "./public-audit-navigation-events-v1.js";
import {
  publishDeterministicMeasurementsV1,
  type PublicAuditPublishedDeterministicMeasurementsV1,
} from "./public-audit-published-deterministic-measurements-v1.js";
import { parsePublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";
import { isPublicAuditBrowserEvidencePhaseCheckpointV1 } from "./public-audit-browser-before-choice-measurements-v1.js";
import { parsePublicAuditNavigationEventsV1 } from "./public-audit-navigation-events-v1.js";
import {
  parsePublicAuditModelAdvisoriesV2,
  type PublicAuditModelAdvisoryV2,
} from "./public-audit-model-advisories-v2.js";
import { isCanonicalPublicAuditHostname } from "./hostname-policy.js";
import {
  parsePublicAuditPerformanceMeasurementsV1,
} from "./public-audit-performance-measurement-parser-v1.js";
import type { PublicAuditPerformanceMeasurementV1 } from "./public-audit-performance-measurement-v1.js";
import { parsePublicAuditAccessibilityMeasurementsV1 } from "./public-audit-accessibility-measurement-parser-v1.js";
import type { PublicAuditAccessibilityMeasurementV1 } from "./public-audit-accessibility-measurement-v1.js";
import type { PublicAuditLunaVisionMeasurementV1 } from "./public-audit-luna-vision-measurement-v1.js";
import { parsePublicAuditLunaVisionMeasurementsV1 } from "./public-audit-luna-vision-measurement-parser-v1.js";
import {
  parsePublicAuditPublishedVisualEvidenceV1,
  type PublicAuditPublishedVisualEvidenceV1,
} from "./public-audit-visual-evidence-v1.js";
import { parseOptionalPublishedConsentNoticeV2, type PublicAuditPublishedConsentNoticeV2 } from "./public-audit-published-consent-notice-v2.js";
import {
  parseOptionalPublishedConsentStageV2,
  type PublicAuditPublishedConsentStageV2,
} from "./public-audit-published-consent-stage-v2.js";
import {
  parsePublicAuditPublishedSecurityDimensionV1,
  type PublicAuditPublishedSecurityDimensionV1,
} from "./public-audit-published-security-dimension-v1.js";
import {
  parseOptionalPublishedScoreV3V2,
  type PublicAuditPublishedScoreV3V2,
} from "./public-audit-published-score-v3-v2.js";
import {
  parseOptionalPublishedScoreV4V2,
  type PublicAuditPublishedScoreV4V2,
} from "./public-audit-published-score-v4-v2.js";

import {
  parsePublicAuditTransparencyMeasurementV1,
  type PublicAuditTransparencyMeasurementV1,
} from "./public-audit-transparency-v1.js";

export const PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V2 = "public-audit-published-report-v2" as const;
export const PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1 = "public-audit-fact-grouping-v1" as const;

/**
 * Hecho inicial de opciones de interés legítimo (pieza A): solo el texto aprobado por el abogado, medido en F0 con contexto
 * limpio. Opcional: los informes anteriores no lo traen y siguen siendo válidos. Nunca contiene etiquetas, valores ni
 * proveedores; F1 y los estados no evaluables no se publican.
 */
export type PublicAuditPublishedLegitimateInterestOptionsV2 = {
  phase: "F0";
  blockTitle: string;
  text: string;
};

export type PublicAuditPublishedReportV2 = Omit<
  PublicAuditPublishedReportV1,
  "policyVersion" | "finalHostname" | "score" | "factGroups" | "rubricVersion" | "rubric" | "timeline" | "coverage" | "legalConsequences"
> & {
  policyVersion: typeof PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V2;
  /** Opcional (AMT2): la API v2 no lo sirve; los informes antiguos con cuantías siguen siendo válidos. */
  legalConsequences?: PublicAuditPublishedLegalConsequenceV1[];
  finalHostname: string | null;
  finalScheme: "http" | "https" | null;
  causalGroupingVersion: typeof PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1;
  navigationEventsVersion: PublicAuditRunV2["navigationEventsVersion"];
  navigationEvents: PublicAuditNavigationEventsV1;
  deterministicMeasurements: PublicAuditPublishedDeterministicMeasurementsV1;
  factGroups: PublicAuditFactGroupV2[];
  modelAdvisories: PublicAuditModelAdvisoryV2[];
  legitimateInterestOptions?: PublicAuditPublishedLegitimateInterestOptionsV2;
  /** Opcional: una fila por perfil (móvil y escritorio) cuando la etapa de rendimiento está activa. Ver contrato v1. */
  performanceMeasurements?: PublicAuditPerformanceMeasurementV1[];
  /** Opcional: una fila por perfil cuando la bandera de accesibilidad está encendida. Ausente = bandera apagada. */
  accessibilityMeasurements?: PublicAuditAccessibilityMeasurementV1[];
  /** Opcional: una fila de escritorio cuando el reconocimiento visual de Luna se ha ejecutado. Ausente = bandera apagada o no ejecutado. */
  visualRecognitionMeasurements?: PublicAuditLunaVisionMeasurementV1[];
  rubricVersion: PublicAuditRubricResultV2["rubricVersion"] | PublicAuditRubricResultV3["rubricVersion"] |
    PublicAuditRubricResultV4["rubricVersion"];
  rubric: PublicAuditRubricResultV2 | PublicAuditRubricResultV3 | PublicAuditRubricResultV4;
  /** Informes nuevos (rúbrica V4): la nota única. Publicados antes: su nota de rúbrica V2/V3. */
  score: PublicAuditScoreV2 | PublicAuditPublishedSingleScoreV1;
  /** Opcional: dimensión Transparencia (peso cero). Ausente = bandera apagada o no medida. */
  transparencyMeasurement?: PublicAuditTransparencyMeasurementV1;
  /** La carga de la portada agotó la espera (literal del dictamen 16, C4, en la cronología). */
  pageLoadCauseCode?: "page_load_incomplete";
  /** Opcional: etapa de consentimiento (estado y motivo cerrados). Ausente en informes anteriores. */
  consentStage?: PublicAuditPublishedConsentStageV2;
  /** Opcional: aviso de consentimiento visible medido en las dos cargas iniciales. Ausente en informes anteriores o con la bandera apagada. */
  consentNotice?: PublicAuditPublishedConsentNoticeV2;
  consentChoice?: PublicAuditPublishedConsentChoiceV2;
  /** Opcional, aditivo. Qué se pulsó en cada carga. */
  consentClicks?: PublishedConsentClickV2[];
  /** Opcional (rúbrica V5): lo leído de Microsoft Clarity en las cargas limpias antes de elegir. */
  clarityBeforeChoice?: PublicAuditPublishedClarityBeforeChoiceV1;
  beforeChoiceConnections?: PublicAuditPublishedBeforeChoiceV1;
  /** Opcional: hashes de los recortes que acreditan la ausencia de aviso. Solo con el tope 39; la imagen nunca se publica. */
  visualEvidence?: PublicAuditPublishedVisualEvidenceV1;
  /** Opcional: nota V3 sin `sealAllowed` (el sello no se publica en el MVP). Ausente en informes anteriores. */
  scoreV3?: PublicAuditPublishedScoreV3V2;
  /** Opcional (DIC40D): nota V4 por dimensiones; bloque hermano de `scoreV3`. Ausente = el informe no cambia. */
  scoreV4?: PublicAuditPublishedScoreV4V2;
  /** Opcional: nota propia de la dimensión de seguridad; no entra en la nota global. Ausente = bandera apagada. */
  securityDimension?: PublicAuditPublishedSecurityDimensionV1;
  timeline: Array<PublicAuditPublishedReportV1["timeline"][number] & { diagnosticCode?: "assessment_incomplete" }>;
  coverage: Omit<PublicAuditPublishedReportV1["coverage"], "unobserved"> & {
    unobserved: Array<PublicAuditPublishedReportV1["coverage"]["unobserved"][number] & { diagnosticCode: "assessment_incomplete" }>;
  };
};

export type PublicAuditCausalGroupValidationContextV2 = {
  run: PublicAuditRunV2;
  findings: readonly PublicAuditFindingV1[];
  evidence: readonly PublicAuditPublishedEvidenceV1[];
  dataFlows: readonly PublicAuditPublishedDataFlowV1[];
  sources: readonly PublicAuditSourceV1[];
  requestedUrl404Context?: {
    requestId: string;
    targetUrl: string;
    openedTargetUrls: { reject: string; accept_withdraw: string };
  };
};

export type PublicAuditPublishedReportV2Context = {
  run: PublicAuditRunV2;
  causalRuleRefs: readonly string[];
  requestedUrl404Context?: PublicAuditCausalGroupValidationContextV2["requestedUrl404Context"];
  validateCausalGroup: (
    group: PublicAuditFactGroupV2,
    context: PublicAuditCausalGroupValidationContextV2,
  ) => boolean;
};

export type PublicAuditStoredReportV2Context = {
  run: PublicAuditRunV2;
  causalRuleRefs: readonly string[];
};

/**
 * Validates only the public V2 DTO shape and its internally checkable
 * references/arithmetic. The API must validate the aggregate against its Run
 * and trusted causal registry before publishing this DTO.
 */
export function parsePublicAuditPublicReportV2(input: unknown): PublicAuditPublishedReportV2 {
  try {
    if (!isPlainRecord(input)) invalid();
    const keys = [
      "policyVersion", "reportId", "runId", "hostname", "finalHostname", "finalScheme",
      "profileVersion", "deterministicRulesVersion", "rubricVersion", "presentationCatalogVersion",
      "summaryCode", "status", "startedAt", "completedAt", "redirectChain", "timeline", "consentStates",
      "observations", "findings", "causalGroupingVersion", "factGroups", "score", "rubric", "sources",
      "evidence", "recipientObservationStatus", "dataFlows", "coverage", "diagnostics",
      "limitations", "navigationEventsVersion", "navigationEvents", "deterministicMeasurements",
    ];
    if (!hasExactKeys(input, keys, ["modelAdvisories", "legitimateInterestOptions", "performanceMeasurements", "accessibilityMeasurements", "visualRecognitionMeasurements", "consentStage", "consentNotice", "scoreV3", "scoreV4", "legalConsequences", "securityDimension", "visualEvidence", "transparencyMeasurement", "pageLoadCauseCode", "consentChoice", "consentClicks", "clarityBeforeChoice", "beforeChoiceConnections"]) || input.policyVersion !== PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V2 ||
        !PUBLIC_AUDIT_SUPPORTED_REPORT_RUBRIC_VERSIONS.includes(input.rubricVersion as PublicAuditSupportedReportRubricVersion) ||
        input.causalGroupingVersion !== PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1 ||
        typeof input.reportId !== "string" || typeof input.runId !== "string" || input.reportId === input.runId ||
        input.profileVersion !== "public-audit-v1" ||
        typeof input.hostname !== "string" || !isCanonicalHost(input.hostname) ||
        input.finalHostname !== null && (typeof input.finalHostname !== "string" || !isCanonicalHost(input.finalHostname)) ||
        input.finalScheme !== null && input.finalScheme !== "http" && input.finalScheme !== "https" ||
        input.finalHostname === null && input.finalScheme !== null ||
        input.finalHostname !== null && input.finalScheme === null ||
        !isCanonicalUtc(input.startedAt) || !isCanonicalUtc(input.completedAt) ||
        Date.parse(input.startedAt) > Date.parse(input.completedAt) ||
        !isPlainRecord(input.navigationEvents) || input.navigationEventsVersion !== input.navigationEvents.navigationEventsVersion) invalid();

    const navigationEvents = parsePublicAuditNavigationEventsV1(input.navigationEvents, {
      requestedHostname: input.hostname as string,
      startedAt: input.startedAt,
      completedAt: input.completedAt,
    });
    validatePublicDestination(input, navigationEvents);
    validatePublicMeasurements(input.deterministicMeasurements);
    validateCauseDiagnostics(input.timeline, input.coverage);
    const v1Input = withLegalConsequencesForV1(makeV1CompatibilityProjection(makePublicV1Projection(input)), input);
    const parsedV1 = parsePublicAuditPublishedReportV1(v1Input, { legalConsequencesOmitted: !Object.hasOwn(input, "legalConsequences") });
    const modelAdvisories = Object.hasOwn(input, "modelAdvisories")
      ? parsePublicAuditModelAdvisoriesV2(input.modelAdvisories, {
      evidenceRefs: parsedV1.evidence.map(({ evidenceRef }) => evidenceRef),
      sourceRefs: parsedV1.sources.map(({ sourceRef }) => sourceRef),
      })
      : [];
    const findings = parsePublicAuditFindingsV1(input.findings, {
      evidenceRefs: parsedV1.evidence.map(({ evidenceRef }) => evidenceRef),
      sourceRefs: parsedV1.sources.map(({ sourceRef }) => sourceRef),
    });
    const factGroups = parsePublicFactGroups(input.factGroups, findings, parsedV1.evidence.map(({ evidenceRef }) => evidenceRef));
    const arithmeticGroups = factGroups.map((group) => {
      const { causalRuleRef, ...arithmeticGroup } = group;
      void causalRuleRef;
      return arithmeticGroup;
    });
    const rubric = calculateRubricForVersion(input.rubricVersion as PublicAuditSupportedReportRubricVersion, {
      essentialObservationStatus: parsedV1.coverage.essentialObservationStatus,
      findings,
      factGroups: arithmeticGroups,
      evidenceRefs: parsedV1.evidence.map(({ evidenceRef }) => evidenceRef),
      sourceRefs: parsedV1.sources.map(({ sourceRef }) => sourceRef),
    });
    if (!sameJson(input.rubric, rubric)) invalid();
    const score = parseScoreForRubric(input, rubric, {
      essentialObservation: parsedV1.coverage.essentialObservationStatus,
      factGroups,
      findings,
      evidenceRefs: parsedV1.evidence.map(({ evidenceRef }) => evidenceRef),
      evidence: parsedV1.evidence,
    });

    return {
      ...publishedV1Fields(parsedV1, input),
      diagnostics: keepSkippedDiagnostics(parsedV1.diagnostics, input.diagnostics),
      timeline: input.timeline as PublicAuditPublishedReportV2["timeline"],
      coverage: input.coverage as PublicAuditPublishedReportV2["coverage"],
      findings,
      policyVersion: PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V2,
      finalHostname: input.finalHostname as string | null,
      finalScheme: input.finalScheme as "http" | "https" | null,
      rubricVersion: rubric.rubricVersion,
      rubric,
      causalGroupingVersion: PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1,
      navigationEventsVersion: input.navigationEventsVersion as PublicAuditRunV2["navigationEventsVersion"],
      navigationEvents,
      deterministicMeasurements: input.deterministicMeasurements as PublicAuditPublishedDeterministicMeasurementsV1,
      factGroups,
      modelAdvisories,
      ...optionalLegitimateInterestOptions(input),
      ...parseOptionalPublishedConsentStageV2(input),
      ...parseOptionalPublishedConsentNoticeV2(input),
      ...parseOptionalPublishedConsentChoiceV2(input),
      ...parseOptionalPublishedConsentClicksV2(input),
      ...parseOptionalPublishedClarityBeforeChoiceV1(input),
      ...parseOptionalPublishedBeforeChoiceV1(input),
      ...parseOptionalPublishedScoreV3V2(input, findings),
      ...parseOptionalPublishedScoreV4V2(input, findings),
      ...optionalPerformanceMeasurements(input, parsedV1.evidence.map(({ evidenceRef }) => evidenceRef)),
      ...optionalAccessibilityMeasurements(input),
      ...optionalVisualRecognitionMeasurements(input),
      ...optionalTransparencyMeasurement(input),
      ...optionalSecurityDimension(input),
      ...optionalPageLoadCause(input),
      ...optionalVisualEvidence(input, score),
      score,
    };
  } catch {
    throw new Error("public_audit_public_report_v2_invalid");
  }
}

const MAX_REPORT_BYTES_ITEMS = 10_000;
const PUBLISHED_BROWSER_KINDS = ["cookie", "web_storage", "third_party_request"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const PUBLIC_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const REASON_CODE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+){0,15}$/u;

/** Parses a V2 report only against its validated Run and registered causal validators. */
export function parsePublicAuditPublishedReportV2(
  input: unknown,
  context: PublicAuditPublishedReportV2Context,
): PublicAuditPublishedReportV2 {
  return parseReport(input, context, true);
}

/** Revalidates a persisted report without re-running checks that require ephemeral admission context. */
export function parsePublicAuditStoredReportV2(
  input: unknown,
  context: PublicAuditStoredReportV2Context,
): PublicAuditPublishedReportV2 {
  return parseReport(input, context, false);
}

function parseReport(
  input: unknown,
  context: PublicAuditPublishedReportV2Context | PublicAuditStoredReportV2Context,
  verifyCausality: boolean,
): PublicAuditPublishedReportV2 {
  // H1: el mensaje público del rechazo no cambia; el paso y los nombres de campo (nunca valores) viajan en el error.
  let step = "context";
  let fields: string[] = [];
  try {
    validateContext(context, verifyCausality);
    step = "shape";
    if (!isPlainRecord(input)) invalid();
    const v2Keys = [
      "policyVersion", "reportId", "runId", "hostname", "finalHostname", "finalScheme",
      "profileVersion", "deterministicRulesVersion", "rubricVersion", "presentationCatalogVersion",
      "summaryCode", "status", "startedAt", "completedAt", "redirectChain", "timeline", "consentStates",
      "observations", "findings", "causalGroupingVersion", "factGroups", "score", "rubric", "sources",
      "evidence", "recipientObservationStatus", "dataFlows", "coverage", "diagnostics",
      "limitations", "navigationEventsVersion", "navigationEvents", "deterministicMeasurements",
    ];
    const optionalKeys = ["modelAdvisories", "legitimateInterestOptions", "performanceMeasurements", "accessibilityMeasurements", "visualRecognitionMeasurements", "consentStage", "consentNotice", "scoreV3", "scoreV4", "legalConsequences", "securityDimension", "visualEvidence", "transparencyMeasurement", "pageLoadCauseCode", "consentChoice", "consentClicks", "clarityBeforeChoice", "beforeChoiceConnections"];
    if (!hasExactKeys(input, v2Keys, optionalKeys)) {
      fields = [
        ...Object.keys(input).filter((key) => !v2Keys.includes(key) && !optionalKeys.includes(key)),
        ...v2Keys.filter((key) => !Object.hasOwn(input, key)).map((key) => `missing:${key}`),
      ].filter((name) => /^[A-Za-z0-9_:]{1,64}$/u.test(name)).slice(0, 8);
      invalid();
    }
    step = "versions";
    if (input.policyVersion !== PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V2 ||
        !PUBLIC_AUDIT_SUPPORTED_REPORT_RUBRIC_VERSIONS.includes(input.rubricVersion as PublicAuditSupportedReportRubricVersion) ||
        input.causalGroupingVersion !== PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1 ||
        typeof input.reportId !== "string" || typeof input.runId !== "string" || input.reportId === input.runId) invalid();

    const run = context.run;
    step = "cause_diagnostics";
    validateCauseDiagnostics(input.timeline, input.coverage);
    const publishedMeasurements = publishDeterministicMeasurementsV1(run.deterministicMeasurements);
    step = "run_consistency";
    const runChecks: ReadonlyArray<readonly [string, () => boolean]> = [
      ["runId", () => input.runId === run.runId],
      ["hostname", () => input.hostname === run.hostname],
      ["finalHostname", () => input.finalHostname === run.finalHostname],
      ["finalScheme", () => input.finalScheme === run.finalScheme],
      ["profileVersion", () => input.profileVersion === run.profileVersion],
      ["deterministicRulesVersion", () => input.deterministicRulesVersion === run.deterministicRulesVersion],
      ["startedAt", () => input.startedAt === run.startedAt],
      ["completedAt", () => input.completedAt === run.completedAt],
      ["status", () => input.status === run.status],
      ["navigationEventsVersion", () => input.navigationEventsVersion === run.navigationEventsVersion],
      ["navigationEvents", () => sameJson(input.navigationEvents, run.navigationEvents)],
      ["deterministicMeasurements", () => sameJson(input.deterministicMeasurements, publishedMeasurements)],
      ["redirectChain", () => sameJson(input.redirectChain, run.redirectChain)],
      ["timeline", () => sameStages(input.timeline, run.stages)],
      ["consentStates", () => sameJson(input.consentStates, run.consentStates)],
      ["coverage", () => sameCoverage(input.coverage, run.coverage)],
      ["sources", () => sameSources(input.sources, run.sources)],
    ];
    const mismatch = runChecks.find(([, matches]) => !matches());
    if (mismatch !== undefined) {
      fields = [mismatch[0]];
      invalid();
    }

    step = "v1_projection";
    const v1Input = withLegalConsequencesForV1(makeV1CompatibilityProjection(makeV1Projection(input, run)), input);
    const parsedV1 = parsePublicAuditPublishedReportV1(v1Input, { legalConsequencesOmitted: !Object.hasOwn(input, "legalConsequences") });
    step = "model_advisories";
    const modelAdvisories = Object.hasOwn(input, "modelAdvisories")
      ? parsePublicAuditModelAdvisoriesV2(input.modelAdvisories, {
      evidenceRefs: parsedV1.evidence.map(({ evidenceRef }) => evidenceRef),
      sourceRefs: parsedV1.sources.map(({ sourceRef }) => sourceRef),
      })
      : [];
    step = "findings";
    const findings = parsePublicAuditFindingsV1(input.findings, {
      evidenceRefs: parsedV1.evidence.map(({ evidenceRef }) => evidenceRef),
      sourceRefs: parsedV1.sources.map(({ sourceRef }) => sourceRef),
    });
    step = "fact_groups";
    const factGroups = parsePublicAuditFactGroupsV2(input.factGroups, {
      findings: findings.map(({ findingId, status, classification, evidenceRefs }) => ({
        findingId, status, classification, evidenceRefs,
      })),
      evidenceRefs: parsedV1.evidence.map(({ evidenceRef }) => evidenceRef),
      causalRuleRefs: context.causalRuleRefs,
    });
    const validationContext: PublicAuditCausalGroupValidationContextV2 = {
      run,
      findings,
      evidence: parsedV1.evidence,
      dataFlows: parsedV1.dataFlows,
      sources: parsedV1.sources,
      ...((context as PublicAuditPublishedReportV2Context).requestedUrl404Context === undefined ? {} : {
        requestedUrl404Context: (context as PublicAuditPublishedReportV2Context).requestedUrl404Context,
      }),
    };
    step = "causal_groups";
    for (const group of factGroups) {
      if (!verifyCausality) continue;
      let verified: boolean;
      try {
        verified = (context as PublicAuditPublishedReportV2Context).validateCausalGroup(group, validationContext);
      } catch {
        invalid();
      }
      if (!verified && group.findingIds.some((findingId) =>
        findings.some((finding) => finding.findingId === findingId && finding.status === "accredited"))) invalid();
    }

    const factGroupsV1 = factGroups.map((group) => {
      const { causalRuleRef, ...arithmeticGroup } = group;
      void causalRuleRef;
      return arithmeticGroup;
    });
    step = "rubric";
    const rubric = calculateRubricForVersion(input.rubricVersion as PublicAuditSupportedReportRubricVersion, {
      essentialObservationStatus: parsedV1.coverage.essentialObservationStatus,
      findings,
      factGroups: factGroupsV1,
      evidenceRefs: parsedV1.evidence.map(({ evidenceRef }) => evidenceRef),
      sourceRefs: parsedV1.sources.map(({ sourceRef }) => sourceRef),
    });
    if (!sameJson(input.rubric, rubric)) invalid();
    step = "score";
    const score = parseScoreForRubric(input, rubric, {
      essentialObservation: parsedV1.coverage.essentialObservationStatus,
      factGroups,
      findings,
      evidenceRefs: parsedV1.evidence.map(({ evidenceRef }) => evidenceRef),
      evidence: parsedV1.evidence,
    });

    // Cada bloque opcional marca su paso: es la regla que el diagnóstico nombra.
    return {
      ...publishedV1Fields(parsedV1, input),
      diagnostics: keepSkippedDiagnostics(parsedV1.diagnostics, input.diagnostics),
      timeline: input.timeline as PublicAuditPublishedReportV2["timeline"],
      coverage: input.coverage as PublicAuditPublishedReportV2["coverage"],
      findings,
      policyVersion: PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V2,
      finalHostname: run.finalHostname,
      finalScheme: run.finalScheme,
      rubricVersion: rubric.rubricVersion,
      rubric,
      causalGroupingVersion: PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1,
      navigationEventsVersion: run.navigationEventsVersion,
      navigationEvents: run.navigationEvents,
      deterministicMeasurements: publishedMeasurements,
      factGroups: factGroups,
      modelAdvisories,
      ...((step = "legitimate_interest_options"), optionalLegitimateInterestOptions(input)),
      ...((step = "consent_stage"), parseOptionalPublishedConsentStageV2(input)),
      ...((step = "consent_notice"), parseOptionalPublishedConsentNoticeV2(input)),
      ...((step = "consent_choice"), parseOptionalPublishedConsentChoiceV2(input)),
      ...((step = "consent_clicks"), parseOptionalPublishedConsentClicksV2(input)),
      ...((step = "clarity_before_choice"), parseOptionalPublishedClarityBeforeChoiceV1(input)),
      ...((step = "before_choice_connections"), parseOptionalPublishedBeforeChoiceV1(input)),
      ...((step = "score_v3"), parseOptionalPublishedScoreV3V2(input, findings)),
      ...((step = "score_v4"), parseOptionalPublishedScoreV4V2(input, findings)),
      ...((step = "performance"), optionalPerformanceMeasurements(input, parsedV1.evidence.map(({ evidenceRef }) => evidenceRef))),
      ...((step = "accessibility"), optionalAccessibilityMeasurements(input)),
      ...((step = "visual_recognition"), optionalVisualRecognitionMeasurements(input)),
      ...((step = "transparency"), optionalTransparencyMeasurement(input)),
      ...((step = "security_dimension"), optionalSecurityDimension(input)),
      ...((step = "page_load_cause"), optionalPageLoadCause(input)),
      ...((step = "visual_evidence"), optionalVisualEvidence(input, score)),
      score,
    };
  } catch {
    throw Object.assign(new Error("public_audit_published_report_v2_invalid"),
      { validationStep: step, ...(fields.length > 0 ? { validationFields: fields } : {}) });
  }
}

/** Los hashes solo pueden acompañar al tope de ausencia que acreditan. */
function optionalVisualEvidence(
  input: Record<string, unknown>,
  score: unknown,
): { visualEvidence?: PublicAuditPublishedVisualEvidenceV1 } {
  if (!Object.hasOwn(input, "visualEvidence")) return {};
  const appliedCap = isPlainRecord(score) && isPlainRecord(score.appliedCap) ? score.appliedCap : undefined;
  if (appliedCap?.reason !== "no_notice_non_exempt_cookies") invalid();
  return { visualEvidence: parsePublicAuditPublishedVisualEvidenceV1(input.visualEvidence) };
}

/** Causa de una portada cuya carga agotó la espera. No cambia nota, estado ni etapas; ausente en informes anteriores. */
function optionalPageLoadCause(input: Record<string, unknown>): { pageLoadCauseCode?: "page_load_incomplete" } {
  if (!Object.hasOwn(input, "pageLoadCauseCode")) return {};
  if (input.pageLoadCauseCode !== "page_load_incomplete") invalid();
  return { pageLoadCauseCode: "page_load_incomplete" };
}

function optionalSecurityDimension(
  input: Record<string, unknown>,
): { securityDimension?: PublicAuditPublishedSecurityDimensionV1 } {
  if (!Object.hasOwn(input, "securityDimension")) return {};
  return { securityDimension: parsePublicAuditPublishedSecurityDimensionV1(input.securityDimension) };
}

function makeV1Projection(input: Record<string, unknown>, run: PublicAuditRunV2): Record<string, unknown> {
  const finalHostname = run.finalHostname ?? run.hostname;
  if (run.finalHostname === null && Array.isArray(input.redirectChain) && input.redirectChain.length !== 0) invalid();
  const factGroups = parseStructuralGroupsForProjection(input.factGroups);
  const findings = parseFindingProjection(input.findings);
  const v1Score = {
    policyVersion: "public-audit-score-v1",
    rubricVersion: input.rubricVersion,
    state: isPlainRecord(input.score) ? input.score.state : null,
    value: isPlainRecord(input.score) ? input.score.value : null,
    reasonCodes: isPlainRecord(input.score) ? input.score.reasonCodes : null,
    severityCaps: findings.filter((finding) => finding.status === "accredited" &&
      (finding.severity === "grave" || finding.severity === "critical"))
      .map((finding) => ({
        findingId: finding.findingId,
        severity: finding.severity,
        maximum: finding.severity === "critical" ? 39 : 50,
      })),
  };
  const result: Record<string, unknown> = {};
  const sharedKeys = [
    "reportId", "runId", "hostname", "profileVersion", "deterministicRulesVersion", "rubricVersion",
    "presentationCatalogVersion", "summaryCode", "status", "startedAt", "completedAt", "redirectChain",
    "timeline", "consentStates", "observations", "findings", "rubric", "sources", "evidence",
    "recipientObservationStatus", "dataFlows", "legalConsequences", "coverage", "diagnostics", "limitations",
  ];
  for (const key of sharedKeys) result[key] = input[key];
  result.timeline = projectTimelineDiagnostics(input.timeline);
  result.coverage = projectCoverageDiagnostics(input.coverage);
  result.diagnostics = projectDiagnosticsForV1(input.diagnostics);
  result.policyVersion = "public-audit-published-report-v1";
  result.finalHostname = finalHostname;
  result.redirectChain = run.finalHostname === null ? [] : input.redirectChain;
  result.factGroups = factGroups;
  result.findings = findings;
  result.score = v1Score;
  return result;
}

function makePublicV1Projection(input: Record<string, unknown>): Record<string, unknown> {
  const hostname = input.hostname;
  if (typeof hostname !== "string") invalid();
  const finalHostname = input.finalHostname;
  const finalScheme = input.finalScheme;
  if (finalHostname !== null && typeof finalHostname !== "string" ||
      finalScheme !== null && finalScheme !== "http" && finalScheme !== "https" ||
      finalHostname === null && (finalScheme !== null || input.redirectChain instanceof Array && input.redirectChain.length > 0) ||
      finalHostname !== null && finalScheme === null) invalid();
  const result: Record<string, unknown> = {};
  const sharedKeys = [
    "reportId", "runId", "hostname", "profileVersion", "deterministicRulesVersion", "rubricVersion",
    "presentationCatalogVersion", "summaryCode", "status", "startedAt", "completedAt", "redirectChain",
    "timeline", "consentStates", "observations", "findings", "rubric", "sources", "evidence",
    "recipientObservationStatus", "dataFlows", "legalConsequences", "coverage", "diagnostics", "limitations",
  ];
  for (const key of sharedKeys) result[key] = input[key];
  result.timeline = projectTimelineDiagnostics(input.timeline);
  result.coverage = projectCoverageDiagnostics(input.coverage);
  result.diagnostics = projectDiagnosticsForV1(input.diagnostics);
  result.policyVersion = "public-audit-published-report-v1";
  result.finalHostname = finalHostname ?? hostname;
  result.redirectChain = finalHostname === null ? [] : input.redirectChain;
  result.factGroups = (input.factGroups as Array<Record<string, unknown>>).map((group) => {
    const { causalRuleRef, ...v1Group } = group;
    void causalRuleRef;
    return v1Group;
  });
  result.findings = input.findings;
  result.score = {
    policyVersion: "public-audit-score-v1",
    rubricVersion: input.rubricVersion,
    state: (input.score as Record<string, unknown>)?.state,
    value: (input.score as Record<string, unknown>)?.value,
    reasonCodes: (input.score as Record<string, unknown>)?.reasonCodes,
    severityCaps: Array.isArray(input.findings) ? input.findings.flatMap((finding) => {
      if (!isPlainRecord(finding) || finding.status !== "accredited" ||
          finding.severity !== "grave" && finding.severity !== "critical" || typeof finding.findingId !== "string") return [];
      return [{
        findingId: finding.findingId,
        severity: finding.severity,
        maximum: finding.severity === "critical" ? 39 : 50,
      }];
    }) : [],
  };
  return result;
}

/** Supplies internally consistent V1-only arithmetic so the unchanged V1 parser can validate shared structure. */
function makeV1CompatibilityProjection(projection: Record<string, unknown>): Record<string, unknown> {
  const findings = parseFindingProjection(projection.findings).map((finding) =>
    finding.classification === "legal" && finding.severity === "critical" ? { ...finding, severity: "grave" } : finding);
  const factGroups = parseStructuralGroupsForProjection(projection.factGroups);
  const evidenceRefs = Array.isArray(projection.evidence)
    ? projection.evidence.flatMap((item) => isPlainRecord(item) && typeof item.evidenceRef === "string" ? [item.evidenceRef] : [])
    : [];
  const sourceRefs = Array.isArray(projection.sources)
    ? projection.sources.flatMap((item) => isPlainRecord(item) && typeof item.sourceRef === "string" ? [item.sourceRef] : [])
    : [];
  const essentialObservationStatus = isPlainRecord(projection.coverage)
    ? projection.coverage.essentialObservationStatus
    : null;
  if (essentialObservationStatus !== "complete" && essentialObservationStatus !== "incomplete" &&
      essentialObservationStatus !== "failed") invalid();
  const rubric = calculatePublicAuditRubricV1({
    essentialObservationStatus,
    findings: findings as unknown as PublicAuditFindingV1[],
    factGroups: factGroups as never,
    evidenceRefs,
    sourceRefs,
  });
  const result: Record<string, unknown> = { ...projection, rubricVersion: rubric.rubricVersion, rubric };
  result.findings = findings;
  result.score = {
    policyVersion: "public-audit-score-v1",
    rubricVersion: rubric.rubricVersion,
    state: rubric.score === null ? "not_evaluable" : "scored",
    value: rubric.score,
    reasonCodes: rubric.score === null ? ["essential_observation_incomplete"] : [],
    severityCaps: findings.flatMap((finding) => finding.status === "accredited" &&
      (finding.severity === "grave" || finding.severity === "critical")
      ? [{ findingId: finding.findingId, severity: finding.severity,
        maximum: finding.severity === "critical" ? 39 : 50 }]
      : []),
  };
  return result;
}

/** Projects the exact internal cause to a generic public diagnostic label for V1 composition checks. */
function projectTimelineDiagnostics(input: unknown): unknown {
  if (!Array.isArray(input)) return input;
  return input.map((item) => {
    if (!isPlainRecord(item) || item.diagnosticCode === undefined) return item;
    const { diagnosticCode, ...entry } = item;
    return { ...entry, causeCode: diagnosticCode };
  });
}

function projectCoverageDiagnostics(input: unknown): unknown {
  if (!isPlainRecord(input) || !Array.isArray(input.unobserved)) return input;
  return {
    ...input,
    unobserved: input.unobserved.map((item) => {
      if (!isPlainRecord(item) || item.diagnosticCode === undefined) return item;
      const { diagnosticCode, ...entry } = item;
      return { ...entry, causeCode: diagnosticCode };
    }),
  };
}

/**
 * La vista v1 proyecta la omisión por diseño como un fallo para validar la composición; el informe v2 conserva el
 * efecto propio `stage_skipped`. Un fallo real de esa misma etapa se mantiene tal cual.
 */
function keepSkippedDiagnostics(v1: PublicAuditDiagnosticsV1, input: unknown): PublicAuditDiagnosticsV1 {
  // Solo se valida lo que aporta el efecto nuevo; el resto sigue la proyección tolerante de siempre.
  if (!isPlainRecord(input) || !Array.isArray(input.diagnostics)) return v1;
  const rawItems = input.diagnostics.filter(isPlainRecord);
  const skippedRaw = rawItems.filter(({ effect }) => effect === "stage_skipped");
  if (skippedRaw.length === 0) return v1;
  const skipped = parsePublicAuditDiagnosticsV1({
    policyVersion: "public-audit-diagnostics-v1", diagnostics: skippedRaw, limitations: [],
  }).diagnostics;
  const failedStages = new Set(rawItems.filter(({ effect }) => effect === "stage_failed").map(({ stage }) => stage));
  return {
    ...v1,
    diagnostics: [
      ...v1.diagnostics.filter(({ stage, code, effect }) => !(effect === "stage_failed" && code === "assessment_incomplete" &&
        skipped.some((item) => item.stage === stage) && !failedStages.has(stage))),
      ...skipped,
    ],
  };
}

/** Projects the specific V2 cause into V1's single generic diagnostic slot for compatibility validation. */
function projectDiagnosticsForV1(diagnostics: unknown): unknown {
  if (!isPlainRecord(diagnostics) || !Array.isArray(diagnostics.diagnostics)) return diagnostics;
  const projected = new Map<string, Record<string, unknown>>();
  for (const diagnostic of diagnostics.diagnostics) {
    if (!isPlainRecord(diagnostic) || typeof diagnostic.stage !== "string") continue;
    // V1 no conoce la omisión por diseño: su vista de compatibilidad usa la forma de fallo que ya acepta la etapa.
    const item: Record<string, unknown> = {
      ...diagnostic, code: "assessment_incomplete",
      ...(diagnostic.effect === "stage_skipped" ? { effect: "stage_failed" } : {}),
    };
    const key = `${item.stage}:${item.code}:${item.effect}:${item.controlId ?? ""}`;
    projected.set(key, item);
  }
  return {
    ...diagnostics,
    diagnostics: [...projected.values()],
  };
}

function parsePublicFactGroups(
  input: unknown,
  findings: PublicAuditPublishedReportV1["findings"],
  evidenceRefs: readonly string[],
): PublicAuditFactGroupV2[] {
  if (!Array.isArray(input) || input.length > 2_000) invalid();
  const findingById = new Map(findings.map((finding) => [finding.findingId, finding]));
  const evidence = new Set(evidenceRefs);
  const groupRefs = new Set<string>();
  const groupedFindingIds = new Set<string>();
  const groups = input.map((item) => {
    if (!isPlainRecord(item)) invalid();
    const hasScale = Object.hasOwn(item, "scaleBasis") || Object.hasOwn(item, "verifiedOrganizations");
    const expectedKeys = hasScale
      ? ["factGroupRef", "causalRuleRef", "findingIds", "evidenceRefs", "scaleBasis", "verifiedOrganizations"]
      : ["factGroupRef", "causalRuleRef", "findingIds", "evidenceRefs"];
    if (!hasExactKeys(item, expectedKeys) || !isPublicReference(item.factGroupRef) || groupRefs.has(item.factGroupRef) ||
        !isPublicReference(item.causalRuleRef) || !isStringReferenceList(item.findingIds, 2_000, UUID) ||
        item.findingIds.length === 0 || !isStringReferenceList(item.evidenceRefs, 2_000, PUBLIC_REFERENCE) ||
        item.evidenceRefs.length === 0 || item.evidenceRefs.some((ref) => !evidence.has(ref))) invalid();
    const groupEvidence = new Set(item.evidenceRefs as string[]);
    for (const findingId of item.findingIds as string[]) {
      const finding = findingById.get(findingId);
      if (!finding || groupedFindingIds.has(findingId) || finding.evidenceRefs.some((ref) => !groupEvidence.has(ref))) invalid();
    }
    let scaleBasis: "tracking_or_data_distribution" | undefined;
    let verifiedOrganizations: PublicAuditFactGroupV2["verifiedOrganizations"];
    if (hasScale) {
      if (item.scaleBasis !== "tracking_or_data_distribution" || !Array.isArray(item.verifiedOrganizations) ||
          item.verifiedOrganizations.length === 0 || item.verifiedOrganizations.length > 100_000 ||
          !(item.findingIds as string[]).some((findingId) => {
            const finding = findingById.get(findingId);
            return finding?.status === "accredited" && finding.classification === "privacy";
          })) invalid();
      const organizationRefs = new Set<string>();
      verifiedOrganizations = item.verifiedOrganizations.map((organization) => {
        if (!isPlainRecord(organization) || !hasExactKeys(organization, ["organizationRef", "evidenceRefs"]) ||
            !isPublicReference(organization.organizationRef) || organizationRefs.has(organization.organizationRef) ||
            !isStringReferenceList(organization.evidenceRefs, 2_000, PUBLIC_REFERENCE) ||
            organization.evidenceRefs.length === 0 ||
            organization.evidenceRefs.some((ref) => !evidence.has(ref) || !groupEvidence.has(ref))) invalid();
        organizationRefs.add(organization.organizationRef as string);
        return { organizationRef: organization.organizationRef as string, evidenceRefs: [...organization.evidenceRefs as string[]] };
      });
      scaleBasis = "tracking_or_data_distribution";
    }
    groupRefs.add(item.factGroupRef as string);
    for (const findingId of item.findingIds as string[]) groupedFindingIds.add(findingId);
    return {
      factGroupRef: item.factGroupRef as string,
      causalRuleRef: item.causalRuleRef as string,
      findingIds: [...item.findingIds as string[]],
      evidenceRefs: [...item.evidenceRefs as string[]],
      ...(scaleBasis === undefined ? {} : { scaleBasis, verifiedOrganizations }),
    };
  });
  if (findings.some((finding) => finding.status === "accredited" && !groupedFindingIds.has(finding.findingId))) invalid();
  return groups;
}

function validatePublicMeasurements(input: unknown): void {
  if (!isPlainRecord(input) || !hasExactKeys(input, ["policyVersion", "requestId", "observations", "evidence"]) ||
      input.policyVersion !== "public-audit-deterministic-measurements-v1" || !isUuid(input.requestId) ||
      !Array.isArray(input.observations) || input.observations.length > 16 ||
      !Array.isArray(input.evidence) || input.evidence.length > 3_200) invalid();
  const evidenceRefs = new Set<string>();
  const phases = ["before_consent", "rejected", "accepted", "withdrawn"];
  const controls = ["DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HDR-01"];
  const causes = ["accept_withdraw_not_executed_in_version", "capture_observation_incomplete", "capture_timeout", "capture_protocol_failed", "capture_budget_exceeded",
    "dns_metadata_unavailable", "dns_observation_limit_exceeded", "dns_resolution_blocked", "tls_metadata_unavailable",
    "tls_validation_failed", "http_metadata_unavailable", "redirect_metadata_inconsistent", "headers_metadata_unavailable",
    ...PUBLIC_AUDIT_HEADERS_OBSERVATION_CAUSES_V2, "required_evidence_missing", "observer_result_invalid"];
  for (const row of input.evidence) {
    if (!isPlainRecord(row) || typeof row.evidenceRef !== "string" || !PUBLIC_REFERENCE.test(row.evidenceRef) ||
        evidenceRefs.has(row.evidenceRef) || !phases.includes(String(row.phase)) || !isCanonicalUtc(row.observedAt) ||
        typeof row.hostname !== "string" || !isCanonicalHost(row.hostname)) invalid();
    evidenceRefs.add(row.evidenceRef);
    validateMeasurementEvidence(row);
  }
  const observationRefs = new Set<string>();
  const seenControlPhases = new Set<string>();
  for (const row of input.observations) {
    if (!isPlainRecord(row) || !hasExactKeys(row, ["policyVersion", "observationRef", "controlId", "phase", "status", "outcome", "causeCode", "observedAt", "evidenceRefs"]) ||
        row.policyVersion !== "public-audit-deterministic-observation-v1" || !isPublicReference(row.observationRef) ||
        observationRefs.has(row.observationRef) || !controls.includes(String(row.controlId)) || !phases.includes(String(row.phase)) ||
        !["observed", "unknown", "failed"].includes(String(row.status)) ||
        !["observed", "inconclusive", "not_observed"].includes(String(row.outcome)) ||
        row.causeCode !== null && !causes.includes(String(row.causeCode)) ||
        row.observedAt !== null && !isCanonicalUtc(row.observedAt) ||
        !isStringReferenceList(row.evidenceRefs, 3_200, PUBLIC_REFERENCE) ||
        row.evidenceRefs.some((ref) => !evidenceRefs.has(ref)) ||
        !observationCoherent(row)) invalid();
    const key = `${row.controlId}:${row.phase}`;
    if (seenControlPhases.has(key)) invalid();
    seenControlPhases.add(key);
    observationRefs.add(row.observationRef);
  }
}

/**
 * Browser rows of the published measurement carry the published recognition (no `catalogVersion`) and exist only in
 * the before-choice baseline (`before_consent`) or after rejecting (`rejected`). Their field rules are the published evidence rules, so the published evidence parser
 * is the single owner of them; the measurement-only keys (`branch`, `checkpoint`, `kind`) are checked here.
 */
function validatePublishedBrowserRow(row: Record<string, unknown>): void {
  if (!isPublicAuditBrowserEvidencePhaseCheckpointV1(row.phase, row.checkpoint)) invalid();
  const { kind, branch, checkpoint, ...evidence } = row;
  void branch;
  void checkpoint;
  parsePublicAuditPublishedEvidenceV1({
    evidence: [{ ...evidence, type: kind }],
    dataFlows: [],
    recipientObservationStatus: "unknown",
    sourceRefs: [],
  });
}

/** Same rule as the internal parser: an observed row has no cause, cites evidence and has a time; any other row has a cause. */
function observationCoherent(row: Record<string, unknown>): boolean {
  const evidenceRefs = row.evidenceRefs as unknown[];
  if (row.status === "observed") {
    return row.outcome === "observed" && row.causeCode === null && row.observedAt !== null && evidenceRefs.length > 0;
  }
  return row.outcome !== "observed" && row.causeCode !== null;
}

function validateCauseDiagnostics(timeline: unknown, coverage: unknown): void {
  if (!Array.isArray(timeline) || !isPlainRecord(coverage) || !Array.isArray(coverage.unobserved)) invalid();
  for (const entry of timeline) {
    if (!isPlainRecord(entry) || !hasAllowedKeys(entry,
      ["stage", "state", "causeCode", "diagnosticCode", "startedAt", "completedAt"])) invalid();
    const incomplete = entry.state !== "complete";
    if (incomplete !== (entry.diagnosticCode === "assessment_incomplete") ||
        incomplete !== (typeof entry.causeCode === "string" && REASON_CODE.test(entry.causeCode))) invalid();
  }
  if (!hasExactKeys(coverage, ["observedControlCount", "unobserved", "essentialObservationStatus"])) invalid();
  for (const item of coverage.unobserved) {
    if (!isPlainRecord(item) || !hasExactKeys(item, ["controlId", "stage", "causeCode", "diagnosticCode"]) ||
        typeof item.causeCode !== "string" || !REASON_CODE.test(item.causeCode) ||
        item.diagnosticCode !== "assessment_incomplete") invalid();
  }
}

function validatePublicDestination(
  report: Record<string, unknown>,
  navigationEvents: ReturnType<typeof parsePublicAuditNavigationEventsV1>,
): void {
  const baselines = (["reject", "accept_withdraw"] as const).map((branch) =>
    navigationEvents.requestedNavigations.find((navigation) =>
      navigation.branch === branch && navigation.phase === "before_consent" && navigation.checkpoint === "initial"));
  if (baselines.some((baseline) => baseline === undefined)) invalid();
  const [reject, accept] = baselines as [NonNullable<(typeof baselines)[number]>, NonNullable<(typeof baselines)[number]>];
  const destinationIsCommon = reject.finalHostname !== null && reject.finalScheme !== null &&
    reject.finalHostname === accept.finalHostname && reject.finalScheme === accept.finalScheme;
  if (destinationIsCommon) {
    if (report.finalHostname !== reject.finalHostname || report.finalScheme !== reject.finalScheme) invalid();
    return;
  }
  if (report.finalHostname !== null || report.finalScheme !== null || report.status !== "incomplete" ||
      !isPlainRecord(report.coverage) || report.coverage.essentialObservationStatus === "complete" ||
      !Array.isArray(report.timeline) || !report.timeline.some((stage) =>
        isPlainRecord(stage) && stage.stage === "navigation" && stage.state !== "complete")) invalid();
}

function validateMeasurementEvidence(row: Record<string, unknown>): void {
  if (row.kind === PUBLIC_AUDIT_TRANSPORT_HSTS_POLICY_KIND_V2) {
    // Sin `branch`: como el hecho de transporte, la política HSTS es autocontenida y la valida su parser.
    try {
      parseTransportHstsPolicyEvidenceV2(row);
    } catch {
      invalid();
    }
    return;
  }
  if (row.kind === PUBLIC_AUDIT_TRANSPORT_HTTP_HOMEPAGE_KIND_V2) {
    // Sin `branch`: el hecho de transporte es autocontenido y lo valida su propio parser.
    try {
      parseTransportHttpHomepageEvidenceV2(row);
    } catch {
      invalid();
    }
    return;
  }
  const base = ["evidenceRef", "phase", "observedAt", "branch", "checkpoint", "hostname", "kind"];
  const typeKeys: Record<string, string[]> = {
    dns: ["status", "aRecordCount", "aaaaRecordCount", "addressClass", "authorization"],
    tls: ["protocol", "certificate", "hostnameMatch"],
    http: ["documentSequence", "requestSequence", "scheme", "resourceType", "responseOutcome", "statusCode", "transition", "redirectSourceSequence", "toHostname", "toScheme", "initiator"],
    headers: ["requestSequence", "statusCode", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"],
    cookie: ["name", "secure", "httpOnly", "sameSite", "session", "setBy", "firstParty", "recognition"],
    web_storage: ["storageKind", "keyName", "recognition"],
    third_party_request: ["resourceType", "statusCode", "outcome", "hasIdentifierParam", "recognition"],
  };
  const keys = typeKeys[String(row.kind)];
  const optionalKeys = row.kind === "tls" ? [...PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOL_FIELDS_V1]
    : row.kind === "headers" ? [...PUBLIC_AUDIT_HEADER_PRESENCE_KEYS_V1]
      : row.kind === "third_party_request" ? ["documentedEndpoint", "attemptedCategories"] : [];
  if (!keys || !hasExactKeys(row, [...base, ...keys], optionalKeys) || !["reject", "accept_withdraw"].includes(String(row.branch)) ||
      row.kind === "tls" && optionalKeys.some((key) => Object.hasOwn(row, key) && typeof row[key] !== "boolean") ||
      row.kind === "headers" && optionalKeys.some((key) => Object.hasOwn(row, key)) && !isPublicAuditHeaderPresenceV1(row) ||
      !["initial", "after_action", "after_reload"].includes(String(row.checkpoint))) invalid();
  if (PUBLISHED_BROWSER_KINDS.includes(String(row.kind))) {
    validatePublishedBrowserRow(row);
    return;
  }
  if (row.kind === "dns" && (!["resolved", "resolution_failed"].includes(String(row.status)) ||
      !nullableBoundedInteger(row.aRecordCount, 100_000) || !nullableBoundedInteger(row.aaaaRecordCount, 100_000) ||
      !["all_public", "contains_non_public", "unknown"].includes(String(row.addressClass)) ||
      !["authorized", "blocked", "unknown"].includes(String(row.authorization)))) invalid();
  if (row.kind === "tls" && (row.protocol !== null && !["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3", "other"].includes(String(row.protocol)) ||
      !["valid", "invalid", "expired", "self_signed", "unknown"].includes(String(row.certificate)) ||
      !["match", "mismatch", "unknown"].includes(String(row.hostnameMatch)))) invalid();
  if (row.kind === "http" && (!boundedInteger(row.documentSequence, 0, 100_000) ||
      !boundedInteger(row.requestSequence, 0, 100_000) || !["http", "https"].includes(String(row.scheme)) ||
      !["document", "stylesheet", "image", "media", "font", "script", "texttrack", "xhr", "fetch", "eventsource", "websocket", "manifest", "other"].includes(String(row.resourceType)) ||
      !["completed", "failed", "blocked", "pending"].includes(String(row.responseOutcome)) ||
      !nullableHttpStatus(row.statusCode) || !["initial", "http_redirect", "redirect_destination", "document_navigation"].includes(String(row.transition)) ||
      !nullableBoundedInteger(row.redirectSourceSequence, 100_000) ||
      row.toHostname !== null && (typeof row.toHostname !== "string" || !isCanonicalHost(row.toHostname)) ||
      row.toScheme !== null && !["http", "https"].includes(String(row.toScheme)) ||
      row.initiator !== null && !["script", "unknown"].includes(String(row.initiator)))) invalid();
  if (row.kind === "headers" && (!boundedInteger(row.requestSequence, 0, 100_000) ||
      !boundedInteger(row.statusCode, 100, 599) || typeof row.hsts !== "boolean" || typeof row.nosniff !== "boolean" ||
      typeof row.frameProtection !== "boolean" || typeof row.referrerPolicy !== "boolean" || typeof row.csp !== "boolean")) invalid();
}

function isCanonicalHost(value: string): boolean {
  return isCanonicalPublicAuditHostname(value);
}

function isStringReferenceList(input: unknown, maximum: number, pattern: RegExp): input is string[] {
  return Array.isArray(input) && input.length <= maximum && input.every((item) => typeof item === "string" && pattern.test(item)) &&
    new Set(input).size === input.length;
}

function isPublicReference(input: unknown): input is string {
  return typeof input === "string" && PUBLIC_REFERENCE.test(input);
}

function isUuid(input: unknown): input is string {
  return typeof input === "string" && UUID.test(input);
}

function boundedInteger(input: unknown, minimum: number, maximum: number): input is number {
  return Number.isInteger(input) && (input as number) >= minimum && (input as number) <= maximum;
}

function nullableBoundedInteger(input: unknown, maximum: number): input is number | null {
  return input === null || boundedInteger(input, 0, maximum);
}

function nullableHttpStatus(input: unknown): input is number | null {
  return input === null || boundedInteger(input, 100, 599);
}

function isCanonicalUtc(input: unknown): input is string {
  if (typeof input !== "string") return false;
  const value = Date.parse(input);
  return Number.isFinite(value) && new Date(value).toISOString() === input;
}

function parseStructuralGroupsForProjection(input: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(input) || input.length > 2_000) invalid();
  return input.map((item) => {
    if (!isPlainRecord(item)) invalid();
    const projected: Record<string, unknown> = {};
    for (const key of ["factGroupRef", "findingIds", "evidenceRefs"]) {
      if (Object.hasOwn(item, key)) projected[key] = item[key];
    }
    return projected;
  });
}

function parseFindingProjection(input: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(input) || input.length > MAX_REPORT_BYTES_ITEMS) invalid();
  return input.map((item) => {
    if (!isPlainRecord(item)) invalid();
    return { ...item };
  });
}

function sameStages(reportTimeline: unknown, runStages: PublicAuditRunV2["stages"]): boolean {
  if (!Array.isArray(reportTimeline) || reportTimeline.length !== runStages.length) return false;
  return reportTimeline.every((entry, index) => {
    if (!isPlainRecord(entry)) return false;
    const stage = runStages[index];
    return stage !== undefined && entry.stage === stage.stage && entry.state === stage.state &&
      (entry.causeCode ?? undefined) === (stage.causeCode ?? undefined) &&
      (stage.state === "complete" ? entry.diagnosticCode === undefined : entry.diagnosticCode === "assessment_incomplete");
  });
}

function sameCoverage(reportCoverage: unknown, runCoverage: PublicAuditRunV2["coverage"]): boolean {
  if (!isPlainRecord(reportCoverage) || reportCoverage.essentialObservationStatus !== runCoverage.essentialObservationStatus ||
      !Array.isArray(reportCoverage.unobserved) || reportCoverage.unobserved.length !== runCoverage.unobserved.length) return false;
  return reportCoverage.unobserved.every((item, index) => {
    if (!isPlainRecord(item)) return false;
    const runItem = runCoverage.unobserved[index];
    return runItem !== undefined && item.controlId === runItem.controlId && item.stage === runItem.stage &&
      item.causeCode === runItem.causeCode && item.diagnosticCode === "assessment_incomplete";
  });
}

function sameSources(reportSources: unknown, runSources: PublicAuditRunV2["sources"]): boolean {
  if (!Array.isArray(reportSources) || reportSources.length !== runSources.length) return false;
  const refs = new Map<string, string>();
  for (const source of reportSources) {
    if (!isPlainRecord(source) || typeof source.sourceRef !== "string" || typeof source.version !== "string" ||
        refs.has(source.sourceRef)) return false;
    refs.set(source.sourceRef, source.version);
  }
  return runSources.every(({ sourceRef, version }) => refs.get(sourceRef) === version);
}

function validateContext(
  context: PublicAuditPublishedReportV2Context | PublicAuditStoredReportV2Context,
  verifyCausality: boolean,
): void {
  if (!isPlainRecord(context) || !isPlainRecord(context.run) || context.run.policyVersion !== "public-audit-run-v2" ||
      !Array.isArray(context.causalRuleRefs) || context.causalRuleRefs.length > 256 ||
      context.causalRuleRefs.some((ref) => typeof ref !== "string") ||
      verifyCausality && typeof (context as PublicAuditPublishedReportV2Context).validateCausalGroup !== "function" ||
      !verifyCausality && Object.hasOwn(context, "validateCausalGroup")) invalid();
  const refs = context.causalRuleRefs as readonly string[];
  if (new Set(refs).size !== refs.length || refs.some((ref) => !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(ref))) invalid();
}

function sameJson(left: unknown, right: unknown): boolean {
  return canonicalJson(left) === canonicalJson(right);
}

function canonicalJson(input: unknown): string {
  if (Array.isArray(input)) return `[${input.map(canonicalJson).join(",")}]`;
  if (isPlainRecord(input)) {
    const keys = Object.keys(input).sort(compareCanonicalKeys);
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(input[key])}`).join(",")}}`;
  }
  return JSON.stringify(input);
}

function compareCanonicalKeys(left: string, right: string): number {
  const localeOrder = left.localeCompare(right, "en-US", {
    usage: "sort",
    sensitivity: "variant",
    caseFirst: "false",
    numeric: false,
  });
  if (localeOrder !== 0) return localeOrder;
  return left < right ? -1 : left > right ? 1 : 0;
}

/** AMT2: sin `legalConsequences` en el informe, el parser V1 recibe una lista vacía y no exige consecuencias. */
function withLegalConsequencesForV1(projection: Record<string, unknown>, input: Record<string, unknown>): Record<string, unknown> {
  return { ...projection, legalConsequences: Object.hasOwn(input, "legalConsequences") ? input.legalConsequences : [] };
}

/** Quita `legalConsequences` del resultado V2 cuando el informe no lo traía (nunca se inventa una lista vacía). */
function publishedV1Fields(parsed: PublicAuditPublishedReportV1, input: Record<string, unknown>): PublicAuditPublishedReportV1 {
  if (Object.hasOwn(input, "legalConsequences")) return parsed;
  const { legalConsequences, ...withoutLegal } = parsed;
  void legalConsequences;
  return withoutLegal as PublicAuditPublishedReportV1;
}

function hasExactKeys(input: Record<string, unknown>, keys: readonly string[], optional: readonly string[] = []): boolean {
  const actual = Reflect.ownKeys(input);
  const allowed = new Set([...keys, ...optional]);
  return keys.every((key) => Object.hasOwn(input, key)) &&
    actual.every((key) => typeof key === "string" && allowed.has(key));
}

function hasAllowedKeys(input: Record<string, unknown>, keys: readonly string[]): boolean {
  return Reflect.ownKeys(input).every((key) => typeof key === "string" && keys.includes(key));
}

function isPlainRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}

/** Campo opcional: ausente en informes anteriores; si existe, debe ser exactamente el hecho inicial F0 con su texto. */
function optionalLegitimateInterestOptions(
  input: Record<string, unknown>,
): { legitimateInterestOptions?: PublicAuditPublishedLegitimateInterestOptionsV2 } {
  if (!Object.hasOwn(input, "legitimateInterestOptions")) return {};
  const value = input.legitimateInterestOptions;
  if (!isPlainRecord(value) || !hasExactKeys(value, ["phase", "blockTitle", "text"]) || value.phase !== "F0" ||
      !isBoundedText(value.blockTitle) || !isBoundedText(value.text)) invalid();
  return {
    legitimateInterestOptions: { phase: "F0", blockTitle: value.blockTitle as string, text: value.text as string },
  };
}

/** Campo opcional: ausente = sin clave en el DTO (informes anteriores). Presente = exactamente una fila por perfil. */
function optionalPerformanceMeasurements(
  input: Record<string, unknown>,
  evidenceRefs: readonly string[],
): { performanceMeasurements?: PublicAuditPerformanceMeasurementV1[] } {
  if (!Object.hasOwn(input, "performanceMeasurements")) return {};
  return {
    performanceMeasurements: parsePublicAuditPerformanceMeasurementsV1(input.performanceMeasurements, { evidenceRefs }),
  };
}

/** Campo opcional: ausente = bandera apagada o informe anterior. Presente = exactamente una fila por perfil. */
function optionalAccessibilityMeasurements(
  input: Record<string, unknown>,
): { accessibilityMeasurements?: PublicAuditAccessibilityMeasurementV1[] } {
  if (!Object.hasOwn(input, "accessibilityMeasurements")) return {};
  return { accessibilityMeasurements: parsePublicAuditAccessibilityMeasurementsV1(input.accessibilityMeasurements) };
}

/** Campo opcional: ausente = no ejecutado o bandera apagada. Presente = exactamente una fila de escritorio. */
function optionalVisualRecognitionMeasurements(
  input: Record<string, unknown>,
): { visualRecognitionMeasurements?: PublicAuditLunaVisionMeasurementV1[] } {
  if (!Object.hasOwn(input, "visualRecognitionMeasurements")) return {};
  return { visualRecognitionMeasurements: parsePublicAuditLunaVisionMeasurementsV1(input.visualRecognitionMeasurements) };
}

/** Campo opcional con peso cero: no entra en rúbrica, nota ni cobertura. */
function optionalTransparencyMeasurement(
  input: Record<string, unknown>,
): { transparencyMeasurement?: PublicAuditTransparencyMeasurementV1 } {
  if (!Object.hasOwn(input, "transparencyMeasurement")) return {};
  return { transparencyMeasurement: parsePublicAuditTransparencyMeasurementV1(input.transparencyMeasurement) };
}

function isBoundedText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 1000;
}

function invalid(): never {
  throw new Error("invalid_public_audit_published_report_v2");
}
