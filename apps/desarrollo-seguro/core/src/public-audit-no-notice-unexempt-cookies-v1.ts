import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import { collectPublicAuditTrackerStorageProvidersV1 } from "./public-audit-tracker-storage-before-choice-v1.js";

/**
 * Regla de ausencia de aviso (`no_notice_unexempt_cookies_before_choice_v1`, spec
 * `public-audit-v2-no-notice-cookies.md`, T4 y T5). Aquí viven solo los identificadores y el criterio de evidencia que
 * el informe publicado y el validador causal necesitan; la decisión de publicar el hallazgo (combinador, Luna) es del
 * worker y no se conecta al informe hasta T8.
 */
export const PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_RULE_V1 = "no_notice_unexempt_cookies_before_choice_v1" as const;
export const PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_FINDING_CODE_V1 = "no_notice_unexempt_cookies_before_choice" as const;
export const PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_CONDUCT_CODE_V1 = "unexempt_cookies_without_visible_consent" as const;
export const PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_SEVERITY_V1 = "grave" as const;

/**
 * Filas de cookies o claves no exentas antes de elegir (criterio E4), sin repetir ninguna. Son las de la regla A: un solo
 * hallazgo agrupa todas, de modo que la misma instalación no se cuenta dos veces (R7).
 */
export function collectPublicAuditNoNoticeEvidenceRefsV1(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
): string[] {
  return [...new Set(collectPublicAuditTrackerStorageProvidersV1(run).flatMap(({ evidenceRefs }) => evidenceRefs))];
}
