import type { PublicAuditPublishedBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import type { PublicAuditV2TransparencyUnmeasured } from "./public-audit-v2-transparency-causes.js";
import type { PublishedConsentClickV2 } from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
import type { PublicAuditPublishedConsentChoiceV2 } from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
import type { PublicAuditPublishedClarityBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-clarity-before-choice-v1";
import type { PublicAuditCaptureCaptureCauseV2 } from "@desarrolloseguro/core";
import type { PublicAuditPublishedConsentNoticeV2 } from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import type { PublicAuditVisualAbsenceEvidenceV1 } from "@desarrolloseguro/core/public-audit-visual-evidence-v1";
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import type { PublicAuditV2BrowserDiagnostic } from "./public-audit-v2-browser-diagnostic.js";
import type { PublicAuditV2ConsentDiagnosis } from "./public-audit-v2-consent-stage-diagnosis.js";
import type { PublicAuditV2NetworkMeasurement } from "./public-audit-v2-network-stage.js";
import { consentBrowserCauseOf } from "./public-audit-v2-consent-browser-cause.js";
import type { PublicAuditProcessorSuccessV2 } from "./public-audit-worker-loop-v2.js";
import type { PublicAuditV2RejectSearchLimitation } from "./public-audit-v2-reject-search.js";

export type PublicAuditIncompleteResultInputV2 = {
  measurement: PublicAuditV2NetworkMeasurement;
  /** The capture to assemble: the network measurement, optionally with the browser facts already attached. */
  capture: PublicAuditBaselineCaptureInputV2;
  targetUrl: string;
  captureCauseCode?: PublicAuditCaptureCaptureCauseV2;
  pageLoadCauseCode?: "page_load_incomplete";
  /** Internal closed diagnosis of the browser observation. Travels with the result, never into the published report. */
  browserDiagnostic?: PublicAuditV2BrowserDiagnostic;
  /** Diagnóstico de la etapa de consentimiento (spec «no aplica», sección 22). Ausente con la bandera apagada. */
  consentDiagnosis?: PublicAuditV2ConsentDiagnosis;
  /** Causas de las señales de Transparencia sin medir. Solo para el diagnóstico. */
  transparencyUnmeasured?: PublicAuditV2TransparencyUnmeasured[];
  /** CUB2 C: dos candidatos a rechazar en el mismo gestor, con la bandera encendida. Ausente o falso: el informe no cambia. */
  rejectAmbiguityLimitation?: boolean;
  createId: () => string;
  /** Etapa de consentimiento publicable (T5c). Ausente con la bandera apagada. */
  consentStage?: PublicAuditPublishedConsentStageV2;
  /** Hecho medido «aviso de consentimiento visible al entrar». Ausente con la bandera apagada. */
  consentNotice?: PublicAuditPublishedConsentNoticeV2;
  consentChoice?: PublicAuditPublishedConsentChoiceV2;
  consentClicks?: PublishedConsentClickV2[];
  /** Nota V3 (T5b). Ausente o apagada, el resultado no cambia. */
  /** INC56: causa de una búsqueda del control de rechazo concluida sin localizarlo. */
  rejectSearchLimitation?: PublicAuditV2RejectSearchLimitation;
  /** Evidencia visual de las dos cargas. Ausente: el tope 39 no se activa. */
  visualAbsenceEvidence?: PublicAuditVisualAbsenceEvidenceV1;
  /** Señal interna de la etapa de ausencia (spec T5c). No se publica. */
  nonExemptCookiesBeforeChoice?: boolean | null;
  noticeOrderDiscordantBefore?: boolean;
  /** Lo leído de Microsoft Clarity en las cargas limpias (dictamen 49). Ausente: ninguna carga lo vio. */
  clarityBeforeChoice?: PublicAuditPublishedClarityBeforeChoiceV1;
  beforeChoiceConnections?: PublicAuditPublishedBeforeChoiceV1;
  /** Bandera de la dimensión de seguridad. Ausente o `false`, el resultado no cambia. */
  securityDimension?: boolean;
};

/**
 * Assembles the unscored, incomplete V2 result shared by every V2 processor. Throws when the aggregate is invalid;
 * the caller decides the closed failure code.
 */
export function assembleIncompleteProcessorResultV2(input: PublicAuditIncompleteResultInputV2): PublicAuditProcessorSuccessV2 {
  const { measurement, targetUrl } = input;
  const consentObservationCause = input.consentDiagnosis === undefined ? null : consentBrowserCauseOf(input.consentDiagnosis.codes);
  const { run, captureFacts, report } = assemblePublicAuditBaselineAggregateV2({
    capture: input.capture,
    ...(input.browserDiagnostic === undefined ? {} : { browserCodes: input.browserDiagnostic.codes }),
    reportId: measurement.reportId,
    startedAt: measurement.startedAt,
    completedAt: measurement.completedAt,
    createId: input.createId,
    captureCauseCode: input.captureCauseCode,
    ...(input.pageLoadCauseCode === undefined ? {} : { pageLoadCauseCode: input.pageLoadCauseCode }),
    ...(measurement.transportHttpHomepage === undefined ? {} : { transportHttpHomepage: measurement.transportHttpHomepage }),
    ...(input.consentStage === undefined ? {} : { consentStage: input.consentStage }),
    ...(input.consentNotice === undefined ? {} : { consentNotice: input.consentNotice }),
    ...(input.consentChoice === undefined ? {} : { consentChoice: input.consentChoice }),
    ...(input.consentClicks === undefined ? {} : { consentClicks: input.consentClicks }),
    ...(consentObservationCause === null ? {} : { consentObservationCause }),
    ...(input.rejectAmbiguityLimitation === undefined ? {} : { rejectAmbiguityLimitation: input.rejectAmbiguityLimitation }),
    ...(input.securityDimension === undefined ? {} : { securityDimension: input.securityDimension }),
    ...(input.rejectSearchLimitation === undefined ? {} : { rejectSearchLimitation: input.rejectSearchLimitation }),
    ...(input.nonExemptCookiesBeforeChoice === undefined ? {} : { nonExemptCookiesBeforeChoice: input.nonExemptCookiesBeforeChoice }),
    ...(input.visualAbsenceEvidence === undefined ? {} : { visualAbsenceEvidence: input.visualAbsenceEvidence }),
    ...(input.noticeOrderDiscordantBefore === true ? { noticeOrderDiscordantBefore: true } : {}),
    ...(input.clarityBeforeChoice === undefined ? {} : { clarityBeforeChoice: input.clarityBeforeChoice }),
    ...(input.beforeChoiceConnections === undefined ? {} : { beforeChoiceConnections: input.beforeChoiceConnections }),
  });
  return {
    // El estado del run decide el resultado: `complete` cuando la observación esencial está completa (Luna informativa).
    outcome: run.status === "complete" ? "ready_for_persistence" : "incomplete",
    analysisId: measurement.analysisId,
    runId: measurement.runId,
    requestId: measurement.requestId,
    reportId: measurement.reportId,
    run: run as unknown as Record<string, unknown>,
    captureFacts: captureFacts as unknown as Record<string, unknown>,
    report: report as unknown as Record<string, unknown>,
    requestedUrl404Context: {
      requestId: measurement.requestId, targetUrl,
      openedTargetUrls: { reject: targetUrl, accept_withdraw: targetUrl },
    },
    ...(input.browserDiagnostic === undefined ? {} : { browserDiagnostic: input.browserDiagnostic }),
    ...(input.consentDiagnosis === undefined ? {} : { consentDiagnosis: input.consentDiagnosis }),
    ...(input.transparencyUnmeasured === undefined ? {} : { transparencyUnmeasured: input.transparencyUnmeasured }),
  };
}
