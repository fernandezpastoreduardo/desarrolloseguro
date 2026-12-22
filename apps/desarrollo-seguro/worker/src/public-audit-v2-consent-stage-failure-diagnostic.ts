/**
 * Diagnóstico seguro de un fallo del glue de la etapa de consentimiento (T2b-4, norma 23). Clasifica un error lanzado por una
 * etapa en un código cerrado. No copia el mensaje del error: un mensaje fuera de la lista de contratos se registra como
 * `unexpected_error`, para no arrastrar datos de la página al diagnóstico.
 */
import {
  CONSENT_STAGE_CONTRACT_ERROR_CODES,
  type ConsentStageContractErrorCode,
  type ConsentStageDiagnostic,
  type ConsentStageDiagnosticStage,
} from "./public-audit-v2-consent-stage-publication-types.js";

export function diagnoseConsentStageError(stage: ConsentStageDiagnosticStage, error: unknown): ConsentStageDiagnostic {
  return Object.freeze({ stage, code: isContractErrorCode(error) ? error.message : "unexpected_error" });
}

function isContractErrorCode(error: unknown): error is Error & { message: ConsentStageContractErrorCode } {
  return error instanceof Error && (CONSENT_STAGE_CONTRACT_ERROR_CODES as ReadonlyArray<string>).includes(error.message);
}
