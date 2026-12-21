/**
 * Comprobación `page_title_missing` (WCAG 2.2 2.4.2, A). Elemento `title` ausente o vacío. Un título con solo
 * espacios cuenta como vacío.
 */
import { candidateFor } from "./public-audit-v2-accessibility-check-candidate.js";
import {
  blockedOutcome,
  evaluatedIssueOutcome,
  evaluatedPassOutcome,
  type PublicAuditAccessibilityCheckOutcomeV1,
} from "./public-audit-v2-accessibility-check-outcome.js";
import type { PublicAuditAccessibilityPageTitleCheckInputV1 } from "./public-audit-v2-accessibility-check-input.js";

export function checkPublicAuditV2AccessibilityPageTitle(
  input: PublicAuditAccessibilityPageTitleCheckInputV1,
): PublicAuditAccessibilityCheckOutcomeV1 {
  if (input.observation.status === "blocked") return blockedOutcome(input.observation.reasonCode);
  if (input.title !== null && input.title.trim().length > 0) return evaluatedPassOutcome();
  // El elemento `title` no tiene posición en la entrada: el candidato identifica el documento (`head`).
  return evaluatedIssueOutcome("page_title_missing", [candidateFor("head", 0, [])], null);
}
