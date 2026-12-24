/**
 * Comprobación previa al tope del control 5 (L1, `tracker_storage_before_choice_v1`) de la nota V3 con Seguridad
 * (SEC4W-5, dictamen 37, punto 1): el tope solo se aplica con la ausencia de mecanismo visible comprobada y reproducible.
 *
 * - Ausencia de mecanismo visible: la etapa de consentimiento es `applicable` con un motivo que no localiza ningún
 *   control de consentimiento (`unexempt_cookies_normal_flow`, o `cookie_policy_not_located`). Con `consent_control_located`
 *   sí hay mecanismo, y con `indeterminate` no hay comprobación.
 * - Reproducible: `nonExemptCookiesBeforeChoice` es `true`, lo que exige dos cargas concordantes con cookies no exentas.
 *
 * Sin estas dos condiciones el hallazgo sigue contando en la dimensión, pero no limita la nota (candidato o no concluyente
 * para el tope, según el dictamen).
 */
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";

const NO_VISIBLE_MECHANISM_MOTIVES: readonly string[] = ["unexempt_cookies_normal_flow", "cookie_policy_not_located"];

export function l1CapVerifiedV3(
  consentStage: PublicAuditPublishedConsentStageV2 | undefined,
  nonExemptCookiesBeforeChoice: boolean | null,
): boolean {
  if (consentStage === undefined || consentStage.status !== "applicable") return false;
  if (!NO_VISIBLE_MECHANISM_MOTIVES.includes(consentStage.motive)) return false;
  return nonExemptCookiesBeforeChoice === true;
}
