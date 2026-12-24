/**
 * Consentimiento «no concluyente» con nota V3 provisional (spec «No concluyente: nota V3 provisional con las partes
 * medidas», `agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-reject-observation.md`, CAP4).
 *
 * Decide, para una etapa de consentimiento ya publicable, si el consentimiento cuenta como «no concluyente» (la nota V3
 * se calcula con las partes medidas, provisional y sin sello) o si sigue el criterio de siempre (`null`).
 * «Sin banner» (ningún control de consentimiento localizado) queda fuera: sigue como hoy, con nota nula.
 */
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";

/** Motivos de la etapa que solo se alcanzan cuando ninguna carga localizó un control de consentimiento («sin banner»). */
const NO_CONTROL_LOCATED_MOTIVES: ReadonlySet<string> = new Set([
  "unexempt_cookies_normal_flow",
  "cookie_policy_not_located",
  "unrecognized_declared_tracking",
  "unrecognized_undeclared",
  "unrecognized_declared_technical",
  "cookie_policy_located_unread",
]);

export type NonConclusiveConsent = {
  /** Etapa que se publica en el informe (sustituye a la de la decisión cuando el rechazo no se observó). */
  readonly publishedStage: PublicAuditPublishedConsentStageV2;
};

/**
 * Devuelve la etapa publicable si el consentimiento es «no concluyente» con nota provisional; `null` si el consentimiento
 * sigue el criterio de siempre (concluyente, o «sin banner», o sin etapa).
 * - Con rechazo observado: solo una etapa `indeterminate` fuera de «sin banner» (captura incompleta, ambigüedad, etc.).
 * - Sin rechazo observado: un control localizado (`consent_control_located`) pasa a `reject_observation_not_evaluated`;
 *   una etapa `indeterminate` fuera de «sin banner» conserva su motivo.
 */
export function nonConclusiveConsentOf(
  consent: PublicAuditPublishedConsentStageV2,
  rejectObserved: boolean,
): NonConclusiveConsent | null {
  if (consent.status === "not_applicable") return null;
  if (consent.status === "indeterminate") {
    return NO_CONTROL_LOCATED_MOTIVES.has(consent.motive) ? null : { publishedStage: consent };
  }
  if (rejectObserved || consent.motive !== "consent_control_located") return null;
  return { publishedStage: { status: "indeterminate", motive: "reject_observation_not_evaluated" } };
}
