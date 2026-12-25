/**
 * Tope del control 5 (L1, `tracker_storage_before_choice_v1`) de la nota V3 (SEC4W-5, SEC4W-7 y DIC40A; dictamen 40 C4,
 * dictamen 10 §3, dictamen 39 §5, spec §8.6). Solo un hallazgo ACREDITADO activa tope; la indeterminación no activa tope.
 *
 * - `no_notice_non_exempt_cookies` (39): ausencia de mecanismo visible comprobada y reproducible. Es la etapa `applicable`
 *   con el motivo `unexempt_cookies_normal_flow` y `nonExemptCookiesBeforeChoice` en `true` (dos cargas concordantes).
 * - `non_exempt_installation_visible_or_indeterminate` (50): mecanismo visible acreditado (etapa `applicable` con el motivo
 *   `consent_control_located`).
 * - `null`: sin tope. Incluye todo resultado `indeterminate` (candidato, no concluyente, observación truncada, cargas
 *   discordantes, etc.), la ausencia sin reproducibilidad, la etapa no aplicable, la ausencia de etapa publicada (no
 *   evaluada) y «política de cookies no localizada» (`cookie_policy_not_located`). El hallazgo sigue contando en la dimensión.
 */
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";

export type L1CapReasonV3 = "no_notice_non_exempt_cookies" | "non_exempt_installation_visible_or_indeterminate";

export function l1CapReasonV3(
  consentStage: PublicAuditPublishedConsentStageV2 | undefined,
  nonExemptCookiesBeforeChoice: boolean | null,
): L1CapReasonV3 | null {
  if (consentStage === undefined) return null;
  // DIC40A (dictamen 40 C4): la indeterminación no activa tope; solo un hallazgo acreditado (etapa `applicable`).
  if (consentStage.status !== "applicable") return null;
  if (consentStage.motive === "consent_control_located") return "non_exempt_installation_visible_or_indeterminate";
  if (consentStage.motive === "unexempt_cookies_normal_flow" && nonExemptCookiesBeforeChoice === true) {
    return "no_notice_non_exempt_cookies";
  }
  return null;
}
