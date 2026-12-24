/**
 * Comprobación previa al tope del control 5 (L1, `tracker_storage_before_choice_v1`) de la nota V3 con Seguridad
 * (SEC4W-5, dictamen 37, punto 1): el tope solo se aplica con la ausencia de mecanismo visible comprobada y reproducible.
 *
 * - Ausencia de mecanismo visible: la etapa de consentimiento es `applicable` con el motivo `unexempt_cookies_normal_flow`
 *   (flujo normal con cookies no exentas y sin control de consentimiento localizado). Con `consent_control_located` sí hay
 *   mecanismo, y con `indeterminate` no hay comprobación. «Política de cookies no localizada» (`cookie_policy_not_located`)
 *   NO es ausencia de mecanismo visible (SEC4W-6, dictamen 39 §5): no activa el tope.
 * - Reproducible: `nonExemptCookiesBeforeChoice` es `true`, lo que exige dos cargas concordantes con cookies no exentas.
 *
 * Sin estas dos condiciones el hallazgo sigue contando en la dimensión, pero no limita la nota (candidato o no concluyente
 * para el tope, según el dictamen).
 */
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";

const NO_VISIBLE_MECHANISM_MOTIVES: readonly string[] = ["unexempt_cookies_normal_flow"];

export function l1CapVerifiedV3(
  consentStage: PublicAuditPublishedConsentStageV2 | undefined,
  nonExemptCookiesBeforeChoice: boolean | null,
): boolean {
  if (consentStage === undefined || consentStage.status !== "applicable") return false;
  if (!NO_VISIBLE_MECHANISM_MOTIVES.includes(consentStage.motive)) return false;
  return nonExemptCookiesBeforeChoice === true;
}
