/**
 * Comprobación `language_not_declared` (WCAG 2.2 3.1.1, A). Atributo `lang` de `html` ausente o vacío.
 * Un valor no vacío basta aunque no sea un código de idioma válido.
 */
import { candidateFor } from "./public-audit-v2-accessibility-check-candidate.js";
import {
  blockedOutcome,
  evaluatedIssueOutcome,
  evaluatedPassOutcome,
  type PublicAuditAccessibilityCheckOutcomeV1,
} from "./public-audit-v2-accessibility-check-outcome.js";
import type { PublicAuditAccessibilityLanguageCheckInputV1 } from "./public-audit-v2-accessibility-check-input.js";

export function checkPublicAuditV2AccessibilityLanguage(
  input: PublicAuditAccessibilityLanguageCheckInputV1,
): PublicAuditAccessibilityCheckOutcomeV1 {
  if (input.observation.status === "blocked") return blockedOutcome(input.observation.reasonCode);
  if (input.htmlLang !== null && input.htmlLang.trim().length > 0) return evaluatedPassOutcome();
  return evaluatedIssueOutcome(
    "language_not_declared",
    [candidateFor("html", 0, input.htmlLang === null ? [] : ["lang"])],
    null,
  );
}
