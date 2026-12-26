import type { PublicAuditPublishedBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import type { PublishedConsentClickV2 } from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
import type { PublicAuditPublishedConsentChoiceV2 } from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
import type { PublicAuditPublishedClarityBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-clarity-before-choice-v1";
import { publicAuditSingleScoreBeforeChoiceAccreditedV1 } from "@desarrolloseguro/core/public-audit-published-single-score-v1";
import type { PublicAuditPublishedConsentNoticeV2 } from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import {
  PUBLIC_AUDIT_DNS_NON_PUBLIC_RULE_V1,
  PUBLIC_AUDIT_HTTP_SERVER_ERROR_RULE_V1,
  PUBLIC_AUDIT_HTTPS_MISSING_RULE_V2,
  PUBLIC_AUDIT_SECURITY_HEADER_RULE_V1,
  PUBLIC_AUDIT_TLS_CERTIFICATE_RULE_V1,
  PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_RULE_V1,
  createPublicAuditCausalValidationV1,
  evaluatePublicAuditDnsNonPublicFindingV1,
  evaluatePublicAuditHttpServerErrorFindingV1,
  evaluatePublicAuditHttpsMissingFindingV2,
  evaluatePublicAuditSecurityHeaderFindingsV1,
  evaluatePublicAuditTlsCertificateFindingV1,
  evaluatePublicAuditTlsObsoleteProtocolsFindingV1,
  parseTransportHttpHomepageEvidenceV2,
  type PublicAuditCaptureCaptureCauseV2,
  type PublicAuditFindingV1,
  type PublicAuditRunV2,
} from "@desarrolloseguro/core";
import {
  createPublicAuditBaselineCaptureBundleV2,
  type PublicAuditBaselineCaptureInputV2,
} from "./public-audit-baseline-capture-bundle-v2.js";
import { evaluatePublicAuditLegalFindingsV2 } from "./public-audit-legal-findings-v2.js";
import { projectIdentifierTransmissionEvidenceV2 } from "./public-audit-identifier-transmission-evidence-projector-v2.js";
import { projectPublicAuditNavigationFactsToEventsV1 } from "./public-audit-navigation-facts-projector-v2.js";
import { composePublicAuditRunV2, type PublicAuditRunComposerV2Result } from "./public-audit-run-composer-v2.js";
import { composePublicAuditReportV2 } from "./public-audit-report-composer-v2.js";
import type { PublicAuditVisualAbsenceEvidenceV1 } from "@desarrolloseguro/core/public-audit-visual-evidence-v1";
import type { ConsentBrowserCauseV2 } from "./public-audit-v2-consent-browser-cause.js";

import type { PublicAuditV2RejectSearchLimitation } from "./public-audit-v2-reject-search.js";
import { siteResponseLimitationOf } from "./public-audit-v2-site-response-limitation.js";

export type PublicAuditBaselineAggregateInputV2 = {
  capture: PublicAuditBaselineCaptureInputV2;
  /**
   * Hecho `transport_http_homepage` de la portada por http:// (tarea 2 del hallazgo B). Ausente (bandera apagada):
   * la run y el informe no cambian.
   */
  transportHttpHomepage?: readonly unknown[];
  reportId: string;
  startedAt: string;
  completedAt: string;
  /** Returns a fresh UUIDv4 for correlating navigation events and findings. */
  createId(): string;
  /** Closed cause of the capture stage when a capture source (the browser) did not complete; defaults to unreached. */
  captureCauseCode?: PublicAuditCaptureCaptureCauseV2;
  /** Carga de la portada agotada: solo viaja al informe; no cambia etapas, cobertura ni nota. */
  pageLoadCauseCode?: "page_load_incomplete";
  /**
   * Valor publicable de la etapa de consentimiento (T5c, PR 1). Ausente = bandera apagada: el agregado es el de antes,
   * incompleto, con la causa genérica. Presente: con transporte, navegador y etapa resuelta el agregado es COMPLETO.
   */
  consentStage?: PublicAuditPublishedConsentStageV2;
  consentNotice?: PublicAuditPublishedConsentNoticeV2;
  consentChoice?: PublicAuditPublishedConsentChoiceV2;
  consentClicks?: PublishedConsentClickV2[];
  /**
   * Causa pública del navegador en la etapa de consentimiento con motivo `observation_failed` (spec
   * `public-audit-v2-observation-causes.md`, sección 3). Ausente: la causa sigue siendo `consent_observation_failed`.
   */
  consentObservationCause?: ConsentBrowserCauseV2;
  /**
   * CUB2 C: dos controles candidatos a rechazar en el mismo gestor. Ausente o `false` (bandera apagada): el informe no
   * cambia. `true`: se declara la limitación `consent_reject_control_ambiguous` sobre el control de consentimiento.
   */
  rejectAmbiguityLimitation?: boolean;
  /** Nota V3 (T5b). Ausente o apagada, el informe no cambia. */
  /**
   * INC56: la búsqueda del control de rechazo concluyó sin localizarlo (spec de rechazo, «Búsqueda concluida»). La
   * lectura posterior al rechazo deja de ser exigible y se declara la causa como limitación del control; no crea
   * hallazgos ni acredita ausencia de aviso.
   */
  rejectSearchLimitation?: PublicAuditV2RejectSearchLimitation;
  /** Códigos cerrados del diagnóstico del navegador; solo para clasificar la respuesta del sitio. No se publican. */
  browserCodes?: readonly string[];
  /** Evidencia visual de las dos cargas. Ausente: el tope 39 no se activa. */
  visualAbsenceEvidence?: PublicAuditVisualAbsenceEvidenceV1;
  /** Señal interna de la etapa de ausencia (spec T5c). Solo alimenta la nota V3; no entra en el informe. */
  nonExemptCookiesBeforeChoice?: boolean | null;
  noticeOrderDiscordantBefore?: boolean;
  /** Lo leído de Microsoft Clarity en las cargas limpias (dictamen 49). Ausente: ninguna carga lo vio. */
  clarityBeforeChoice?: PublicAuditPublishedClarityBeforeChoiceV1;
  beforeChoiceConnections?: PublicAuditPublishedBeforeChoiceV1;
  /** Bandera de la dimensión de seguridad. Ausente o `false`, el informe no cambia. */
  securityDimension?: boolean;
};

const UNREACHED = "capture_observation_incomplete";
/** Causa de la etapa «Análisis asistido» omitida en esta versión (sin Luna). */
const ASSISTED_ANALYSIS_NOT_AVAILABLE = "assisted_analysis_not_available";

function consentStageCauseOf(motive: string, browserCause: ConsentBrowserCauseV2 | undefined): string {
  return motive === "observation_failed" && browserCause !== undefined ? browserCause : `consent_${motive}`;
}
const PROFILE_VERSION = "public-audit-v1";
const RULES_VERSION = "public-audit-rules-v1";

/** Builds the validated `{run, captureFacts, report}` aggregate of an unscored, network-only (incomplete) V2 report. */
export function assemblePublicAuditBaselineAggregateV2(input: PublicAuditBaselineAggregateInputV2) {
  const { capture } = input;
  const bundle = createPublicAuditBaselineCaptureBundleV2(capture);
  const navigationEvents = projectPublicAuditNavigationFactsToEventsV1({
    facts: bundle.navigationFacts, startedAt: input.startedAt, completedAt: input.completedAt, createId: input.createId,
  });
  const baselineObserved = capture.http.state === "observed";
  const checksComplete = [capture.dns, capture.tls, capture.http, capture.headers].every(({ state }) => state === "observed");
  const consent = input.consentStage;
  // «No aplica» (sin cookies no exentas ni control de consentimiento) no tiene nada que rechazar: la ausencia de lectura
  // del paso de rechazo (p. ej. `control_not_found`) no es un hueco de la observación esencial (spec «no aplica», 10.1).
  const rejectSearch = consent === undefined || consent.status === "not_applicable" || capture.browserAfterReject !== undefined
    ? undefined : input.rejectSearchLimitation;
  const rejectObservationRequired = consent?.status !== "not_applicable" && rejectSearch === undefined;
  // Navegador completo: la etapa de consentimiento se publicó, no hubo causa de captura y la carga inicial se observó.
  const browserComplete = consent !== undefined && input.captureCauseCode === undefined && capture.browser !== undefined &&
    (!rejectObservationRequired || capture.browserAfterReject !== undefined) && baselineObserved;
  const rejectAmbiguity = input.rejectAmbiguityLimitation === true;
  const captureObservedWithoutAcceptWithdraw = input.captureCauseCode === undefined && capture.browser !== undefined &&
    (!rejectObservationRequired || capture.browserAfterReject !== undefined) && baselineObserved;
  // Una tecnología sin catalogar es un resultado concluido («no reconocida»), listado como hecho en la evidencia (INC56).
  const consentComplete = browserComplete &&
    (consent.status !== "indeterminate" || consent.motive.startsWith("unrecognized_"));
  const essentialComplete = checksComplete && consentComplete;
  // Luna está fuera del MVP: es una etapa informativa de peso cero. Con la observación esencial completa el run es
  // `complete`; Luna no vuelve provisional la nota (dictamen 37 §8).
  const runStatus = essentialComplete ? "complete" as const : "incomplete" as const;
  // Sin etapa publicada la causa del consentimiento es la genérica de siempre; con etapa, la del navegador o la de la etapa.
  const consentCause = consent === undefined ? UNREACHED
    : browserComplete ? consentStageCauseOf(consent.motive, input.consentObservationCause)
    : (input.captureCauseCode ?? UNREACHED);
  const stages: PublicAuditRunV2["stages"] = [
    { stage: "target_resolution", state: "complete" },
    { stage: "navigation", state: "complete" },
    // CUB2 A3: si lo único que falta es la rama aceptar y retirar (no ejecutada en esta versión), la captura observada
    // (carga inicial y rechazo) queda completa. Cualquier otra causa mantiene la etapa incompleta con su causa real.
    captureObservedWithoutAcceptWithdraw
      ? { stage: "capture", state: "complete" }
      : { stage: "capture", state: "incomplete", causeCode: input.captureCauseCode ?? UNREACHED },
    consentComplete
      ? { stage: "consent", state: "complete" }
      : { stage: "consent", state: "incomplete", causeCode: consentCause },
    checksComplete
      ? { stage: "deterministic_checks", state: "complete" }
      : { stage: "deterministic_checks", state: "incomplete", causeCode: "baseline_source_unavailable" },
    // Luna está fuera de esta versión: su causa es propia y no la de la captura (texto aprobado en
    // textos-a-comprobar-por-el-abogado.md). Los informes antiguos con la causa de captura siguen siendo válidos.
    { stage: "luna_analysis", state: "skipped", causeCode: ASSISTED_ANALYSIS_NOT_AVAILABLE },
    { stage: "persistence", state: "complete" },
  ];
  const composeRun = (sources: PublicAuditRunV2["sources"]): PublicAuditRunComposerV2Result => composePublicAuditRunV2({
    bundle,
    navigationEvents,
    ...(input.transportHttpHomepage === undefined ? {} : { transportHttpHomepage: input.transportHttpHomepage }),
    runId: capture.runId,
    hostname: capture.requestedHostname,
    startedAt: input.startedAt,
    completedAt: input.completedAt,
    status: runStatus,
    profileVersion: PROFILE_VERSION,
    deterministicRulesVersion: RULES_VERSION,
    lunaModelVersion: null,
    stages,
    consentStates: {
      before_consent: baselineObserved ? "observed" : "unavailable",
      // Observed only with the rejected browser checkpoint; the consent stage stays incomplete (accept/withdraw missing).
      rejected: capture.browserAfterReject === undefined ? "unavailable" : "observed",
      accepted: "unavailable", withdrawn: "unavailable",
    },
    sources,
    observations: [],
    coverage: {
      observedControlIds: [],
      // Toda observación esencial incompleta debe declarar su hueco (contrato de core). Con el consentimiento resuelto,
      // el hueco son los checks deterministas no medidos.
      unobserved: consentComplete
        ? deterministicGapsOf(capture)
        : [{ controlId: "DS-CONSENT-01", stage: "consent", causeCode: consentCause }],
      essentialObservationStatus: essentialComplete ? "complete" : "incomplete",
    },
  });
  // Findings are derived only from the measured facts of the run itself; never from the capture input.
  // Measurements do not depend on the declared sources, so a second composition only adds the legal source.
  const measuredComposition = composeRun([]);
  const legal = evaluatePublicAuditLegalFindingsV2(
    measuredComposition.run,
    input.createId,
    projectIdentifierTransmissionEvidenceV2(measuredComposition.captureFacts),
    publicAuditSingleScoreBeforeChoiceAccreditedV1(input.consentNotice),
  );
  // The run declares only the reference and version of each source; the report carries the full catalog entry.
  const runComposition = legal.sources.length === 0
    ? measuredComposition
    : composeRun(legal.sources.map(({ sourceRef, version }) => ({ sourceRef, version })));
  const measuredRun = runComposition.run as PublicAuditRunV2;
  const tlsFinding = evaluatePublicAuditTlsCertificateFindingV1(measuredRun, input.createId());
  // The identifier is consumed only when the finding exists, so runs without obsolete TLS keep their identifiers.
  const obsoleteProtocolsProbe = evaluatePublicAuditTlsObsoleteProtocolsFindingV1(measuredRun, "pending");
  const obsoleteProtocolsFinding = obsoleteProtocolsProbe === null
    ? null
    : { ...obsoleteProtocolsProbe, findingId: input.createId() };
  // Reads only the transport rows the run measured (absent with the flag off): no identifier is consumed without them.
  const transportRows = measuredRun.deterministicMeasurements.evidence
    .filter((evidence) => evidence.kind === "transport_http_homepage")
    .map((evidence) => parseTransportHttpHomepageEvidenceV2(evidence));
  const httpsMissingProbe = evaluatePublicAuditHttpsMissingFindingV2(transportRows, "pending");
  const httpsMissingFinding = httpsMissingProbe === null
    ? null
    : { ...httpsMissingProbe, findingId: input.createId() };
  const headerFindings = evaluatePublicAuditSecurityHeaderFindingsV1(measuredRun, input.createId);
  const serverErrorFinding = evaluatePublicAuditHttpServerErrorFindingV1(measuredRun, input.createId());
  const dnsFinding = evaluatePublicAuditDnsNonPublicFindingV1(measuredRun, input.createId());
  const findings = [
    ...(dnsFinding ? [dnsFinding] : []), ...(tlsFinding ? [tlsFinding] : []),
    ...(obsoleteProtocolsFinding ? [obsoleteProtocolsFinding] : []),
    ...(httpsMissingFinding ? [httpsMissingFinding] : []),
    ...(serverErrorFinding ? [serverErrorFinding] : []),
    ...headerFindings, ...legal.findings,
  ];
  const factGroups = [
    ...(tlsFinding ? [{
      factGroupRef: `tls-certificate-${tlsFinding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_TLS_CERTIFICATE_RULE_V1,
      findingIds: [tlsFinding.findingId],
      evidenceRefs: tlsFinding.evidenceRefs,
    }] : []),
    ...(obsoleteProtocolsFinding ? [{
      factGroupRef: `tls-obsolete-protocols-${obsoleteProtocolsFinding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_RULE_V1,
      findingIds: [obsoleteProtocolsFinding.findingId],
      evidenceRefs: obsoleteProtocolsFinding.evidenceRefs,
    }] : []),
    ...(httpsMissingFinding ? [{
      factGroupRef: `https-redirect-missing-${httpsMissingFinding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_HTTPS_MISSING_RULE_V2,
      findingIds: [httpsMissingFinding.findingId],
      evidenceRefs: httpsMissingFinding.evidenceRefs,
    }] : []),
    ...(dnsFinding ? [{
      factGroupRef: `dns-no-public-address-${dnsFinding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_DNS_NON_PUBLIC_RULE_V1,
      findingIds: [dnsFinding.findingId],
      evidenceRefs: dnsFinding.evidenceRefs,
    }] : []),
    ...(serverErrorFinding ? [{
      factGroupRef: `http-server-error-${serverErrorFinding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_HTTP_SERVER_ERROR_RULE_V1,
      findingIds: [serverErrorFinding.findingId],
      evidenceRefs: serverErrorFinding.evidenceRefs,
    }] : []),
    ...headerFindings.map((finding) => ({
      factGroupRef: `security-header-${finding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_SECURITY_HEADER_RULE_V1,
      findingIds: [finding.findingId],
      evidenceRefs: finding.evidenceRefs,
    })),
    ...legal.factGroups,
  ];
  const siteResponse = siteResponseLimitationOf(capture, input.browserCodes ?? []);
  const { run, report } = composePublicAuditReportV2({
    runComposition,
    reportId: input.reportId,
    ...(capture.legitimateInterestOptions === undefined ? {} : { legitimateInterestOptions: capture.legitimateInterestOptions }),
    ...(capture.performanceMeasurements === undefined ? {} : { performanceMeasurements: capture.performanceMeasurements }),
    ...(capture.accessibilityMeasurements === undefined ? {} : { accessibilityMeasurements: capture.accessibilityMeasurements }),
    ...(input.securityDimension === undefined ? {} : { securityDimension: input.securityDimension }),
    ...(input.pageLoadCauseCode === undefined ? {} : { pageLoadCauseCode: input.pageLoadCauseCode }),
    ...(capture.transparencyMeasurement === undefined ? {} : { transparencyMeasurement: capture.transparencyMeasurement }),
    afterRejectObserved: capture.browserAfterReject !== undefined,
    ...(legal.installedBeforeChoiceWithheld ? { installedBeforeChoiceWithheld: true } : {}),
    findings,
    modelAdvisories: [],
    factGroups,
    sources: legal.sources,
    legalConsequences: legal.legalConsequences,
    // CUB2 A3: la rama aceptar y retirar se declara como limitación propia, sin stage_failed ni coverage_gap.
    // CUB2 C: con la ambigüedad del rechazo (bandera encendida, dos candidatos en el mismo gestor) se añade la suya.
    diagnostics: {
      policyVersion: "public-audit-diagnostics-v1", diagnostics: [],
      limitations: [
        { code: "accept_withdraw_not_executed_in_version", scope: "run" },
        ...(rejectAmbiguity ? [{ code: "consent_reject_control_ambiguous", scope: "control", controlId: "DS-CONSENT-01" }] : []),
        ...(rejectSearch === undefined ? [] : [{ code: rejectSearch, scope: "control", controlId: "DS-CONSENT-01" }]),
        ...(siteResponse === undefined ? [] : [{ code: siteResponse, scope: "run" as const }]),
      ],
    },
    limitations: [
      "accept_withdraw_not_executed_in_version",
      ...(rejectAmbiguity ? ["consent_reject_control_ambiguous" as const] : []),
      ...(rejectSearch === undefined ? [] : [rejectSearch]),
      ...(siteResponse === undefined ? [] : [siteResponse]),
    ],
    summaryCode: summaryCodeFor(findings, runStatus),
    ...(consent === undefined ? {} : { consentStage: consent }),
    ...(input.consentNotice === undefined ? {} : { consentNotice: input.consentNotice }),
    ...(input.consentChoice === undefined ? {} : { consentChoice: input.consentChoice }),
    ...(input.consentClicks === undefined ? {} : { consentClicks: input.consentClicks }),
    ...(input.nonExemptCookiesBeforeChoice === undefined ? {} : { nonExemptCookiesBeforeChoice: input.nonExemptCookiesBeforeChoice }),
    ...(input.visualAbsenceEvidence === undefined ? {} : { visualAbsenceEvidence: input.visualAbsenceEvidence }),
    ...(input.noticeOrderDiscordantBefore === true ? { noticeOrderDiscordantBefore: true } : {}),
    ...(input.clarityBeforeChoice === undefined ? {} : { clarityBeforeChoice: input.clarityBeforeChoice }),
    ...(input.beforeChoiceConnections === undefined ? {} : { beforeChoiceConnections: input.beforeChoiceConnections }),
  }, createPublicAuditCausalValidationV1());
  return { run, captureFacts: runComposition.captureFacts, report };
}

const DETERMINISTIC_CONTROLS = [
  ["dns", "DS-DNS-01"], ["tls", "DS-TLS-01"], ["http", "DS-HTTP-01"], ["headers", "DS-HDR-01"],
] as const;

/** Una entrada de cobertura por cada check determinista sin medir, con la causa cerrada de su fuente. */
function deterministicGapsOf(capture: PublicAuditBaselineCaptureInputV2): PublicAuditRunV2["coverage"]["unobserved"] {
  return DETERMINISTIC_CONTROLS.flatMap(([source, controlId]) => {
    const measured = capture[source];
    return measured.state === "observed" ? [] : [{ controlId, stage: "deterministic_checks" as const, causeCode: measured.cause }];
  });
}

/**
 * Only accredited findings define the summary. An accredited legal violation is the summary whenever one exists; the
 * other accredited findings never downgrade it. Candidates (pending legal review) never change the summary.
 */
function summaryCodeFor(findings: readonly PublicAuditFindingV1[], status: "complete" | "incomplete") {
  const accredited = findings.filter(({ status }) => status === "accredited");
  if (accredited.some(({ classification, certainty }) => classification === "legal" && certainty === "confirmed")) {
    return "confirmed_legal_violation" as const;
  }
  if (accredited.length > 0) return "accredited_findings" as const;
  return status === "complete" ? "audit_complete" as const : "audit_incomplete" as const;
}
