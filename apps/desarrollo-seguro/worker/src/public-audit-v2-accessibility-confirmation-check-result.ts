import {
  type PublicAuditAccessibilityCheckCodeV1,
  type PublicAuditAccessibilityCheckResultV1,
  type PublicAuditAccessibilityConfirmationStateV1,
  type PublicAuditAccessibilityPublishedStateV1,
} from "@desarrolloseguro/core";
import {
  type AccessibilityIssueLoadV1,
  recountConfirmedAccessibilityIssueV1,
} from "./public-audit-v2-accessibility-confirmation-counts.js";
import { imageVariantForConfirmingLoadsV1 } from "./public-audit-v2-accessibility-confirmation-variant.js";

/** Estado publicado de cada estado interno. Una incidencia no confirmada nunca se publica como incidencia. */
const PUBLISHED_STATE_BY_CONFIRMATION: Readonly<
  Record<PublicAuditAccessibilityConfirmationStateV1, PublicAuditAccessibilityPublishedStateV1>
> = {
  confirmed_issue: "confirmed_issue",
  unconfirmed_issue: "no_issue_published",
  no_issue: "no_issue_published",
  not_evaluated: "not_evaluated",
};

/** Resultado publicado de una comprobación a partir de su confirmación y de las cargas que detectan la incidencia. */
export function publishedAccessibilityCheckResultV1(
  code: PublicAuditAccessibilityCheckCodeV1,
  confirmation: PublicAuditAccessibilityConfirmationStateV1,
  issueLoads: readonly AccessibilityIssueLoadV1[],
  noticeCoveredPage = false,
): PublicAuditAccessibilityCheckResultV1 {
  const state = PUBLISHED_STATE_BY_CONFIRMATION[confirmation];
  const isImageCheck = code === "image_text_alternative_missing";
  if (confirmation !== "confirmed_issue") {
    return {
      code, state, variant: isImageCheck ? "text_alternative" : null, counts: null,
      // Solo se describe lo observado: la causa acompaña a «no evaluada», nunca a un resultado medido.
      ...(confirmation === "not_evaluated" && noticeCoveredPage ? { cause: "notice_covering_page" as const } : {}),
    };
  }
  return {
    code,
    state,
    variant: isImageCheck
      ? imageVariantForConfirmingLoadsV1(issueLoads.map((load) => load.candidates))
      : null,
    counts: recountConfirmedAccessibilityIssueV1(code, issueLoads),
  };
}

/** Resultado de una comprobación de un perfil con medición fallida: no evaluada, sin recuento. */
export function notEvaluatedAccessibilityCheckResultV1(
  code: PublicAuditAccessibilityCheckCodeV1,
): PublicAuditAccessibilityCheckResultV1 {
  return {
    code,
    state: "not_evaluated",
    variant: code === "image_text_alternative_missing" ? "text_alternative" : null,
    counts: null,
  };
}
