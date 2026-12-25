/**
 * Tope del control 5 (L1, `tracker_storage_before_choice_v1`) de la nota V3 (SEC4W-5 y SEC4W-7; dictamen 10 §3, dictamen 37
 * punto 1, dictamen 39 §5, spec §8.6). Decide el motivo de tope a partir de la etapa de consentimiento publicada:
 *
 * - `no_notice_non_exempt_cookies` (39): ausencia de mecanismo visible comprobada y reproducible. Es la etapa `applicable`
 *   con el motivo `unexempt_cookies_normal_flow` y `nonExemptCookiesBeforeChoice` en `true` (dos cargas concordantes).
 * - `non_exempt_installation_visible_or_indeterminate` (50): solo mecanismo visible acreditado (`consent_control_located`).
 *   Regla cerrada del desarrollador (2026-12-25): una comprobación INDETERMINADA nunca activa un tope; solo topa un
 *   hallazgo acreditado.
 * - `null`: sin tope. Incluye la etapa `indeterminate` (con cualquier motivo), la ausencia sin reproducibilidad, la etapa no aplicable, la ausencia de etapa publicada y
 *   «política de cookies no localizada» (`cookie_policy_not_located`), que no es ausencia de mecanismo visible (dictamen 39
 *   §5). El hallazgo sigue contando en la dimensión.
 */
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";

export type L1CapReasonV3 = "no_notice_non_exempt_cookies" | "non_exempt_installation_visible_or_indeterminate";

export function l1CapReasonV3(
  consentStage: PublicAuditPublishedConsentStageV2 | undefined,
  nonExemptCookiesBeforeChoice: boolean | null,
): L1CapReasonV3 | null {
  if (consentStage === undefined) return null;
  if (consentStage.status !== "applicable") return null;
  if (consentStage.motive === "consent_control_located") return "non_exempt_installation_visible_or_indeterminate";
  if (consentStage.motive === "unexempt_cookies_normal_flow" && nonExemptCookiesBeforeChoice === true) {
    return "no_notice_non_exempt_cookies";
  }
  return null;
}
