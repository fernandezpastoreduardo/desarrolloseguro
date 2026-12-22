/**
 * Tipos del glue puro de la etapa de consentimiento (T2b-4 de `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`,
 * sección 7). La entrada es la observación de T2a sin `ambiguousCorroborated`, que el glue deriva de los nodos de cada carga.
 */
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import type {
  ConsentStageCookiePolicyObservation,
  ConsentStageLoadObservation,
} from "./public-audit-v2-consent-stage-observation-types.js";
import type { PublicAuditV2BrowserFailureCode } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2NoticeTruncationReason } from "./public-audit-v2-notice-snapshot.js";

/** Una carga previa a elegir sin la corroboración de `ambiguous`, que el glue calcula. */
export type ConsentStagePublicationLoad = Omit<ConsentStageLoadObservation, "ambiguousCorroborated">;

/** Entrada del glue: dos cargas independientes en orden de ejecución y el estado de la política de cookies. */
export type ConsentStagePublicationInput = {
  readonly loads: readonly [ConsentStagePublicationLoad, ConsentStagePublicationLoad];
  readonly cookiePolicy: ConsentStageCookiePolicyObservation;
};

/** Etapa del recorrido en la que se detectó un problema. Cada una corresponde a un módulo distinto. */
export const CONSENT_STAGE_DIAGNOSTIC_STAGES = ["input", "corroboration", "adapter", "stage"] as const;
export type ConsentStageDiagnosticStage = (typeof CONSENT_STAGE_DIAGNOSTIC_STAGES)[number];

/** Errores de contrato conocidos que lanzan los módulos (T2a y glue). Su texto es un código cerrado, nunca datos de la página. */
export const CONSENT_STAGE_CONTRACT_ERROR_CODES = [
  "consent_stage_input_invalid",
  "consent_stage_load_failed_without_failure_code",
  "consent_stage_load_observed_without_page_load",
] as const;
export type ConsentStageContractErrorCode = (typeof CONSENT_STAGE_CONTRACT_ERROR_CODES)[number];

/**
 * Código de diagnóstico: error de contrato, error inesperado, código de fallo de observación o límite de truncado. Ninguno
 * contiene nombres de cookies, textos de control ni URLs.
 */
export type ConsentStageDiagnosticCode =
  | ConsentStageContractErrorCode
  | "unexpected_error"
  | PublicAuditV2BrowserFailureCode
  | PublicAuditV2NoticeTruncationReason;

export type ConsentStageDiagnostic = {
  readonly stage: ConsentStageDiagnosticStage;
  readonly code: ConsentStageDiagnosticCode;
};

/**
 * Resultado del glue. `consentStage` es el valor publicable del DTO (sección 6). `diagnostic` es `null` si la decisión no
 * tiene causa de fallo; en otro caso describe la etapa y el código (solo para el registro seguro, no se publica).
 */
export type ConsentStagePublication = {
  readonly consentStage: PublicAuditPublishedConsentStageV2;
  readonly diagnostic: ConsentStageDiagnostic | null;
  /** Señal interna para la etapa de ausencia de la nota V3. No se publica (spec T5c, «Señal interna»). */
  readonly nonExemptCookiesBeforeChoice: boolean | null;
};
