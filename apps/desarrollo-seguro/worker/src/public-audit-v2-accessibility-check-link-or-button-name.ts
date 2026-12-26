/**
 * Comprobación `link_or_button_name_missing` (WCAG 2.2 2.4.4 y 4.1.2, A). Enlaces o botones sin nombre accesible
 * identificado. Se aplica el algoritmo de nombre accesible del navegador: cualquier origen con texto cuenta, y un
 * icono con aria-label o aria-labelledby es válido.
 *
 * Elementos no ocultos: `a[href]`, `button`, `input type="button"` y elementos con `role` de enlace o de botón. La clase es `button` si la
 * etiqueta es `button` o el rol es `button`; en otro caso, `link`. Recuentos: enlaces (`links`) y botones (`buttons`).
 */
import { sampleCandidatesV1 } from "./public-audit-v2-accessibility-check-candidate.js";
import {
  blockedOutcome,
  evaluatedIssueOutcome,
  evaluatedPassOutcome,
  type PublicAuditAccessibilityCheckOutcomeV1,
} from "./public-audit-v2-accessibility-check-outcome.js";
import {
  attributeValueV1,
  hasUsableAccessibleNameV1,
} from "./public-audit-v2-accessibility-check-element.js";
import type {
  PublicAuditAccessibilityElementsCheckInputV1,
  PublicAuditAccessibilityElementV1,
} from "./public-audit-v2-accessibility-check-input.js";

type InteractiveKind = "link" | "button";

export function checkPublicAuditV2AccessibilityLinkOrButtonNames(
  input: PublicAuditAccessibilityElementsCheckInputV1,
): PublicAuditAccessibilityCheckOutcomeV1 {
  if (input.observation.status === "blocked") return blockedOutcome(input.observation.reasonCode);
  const unnamed: { element: PublicAuditAccessibilityElementV1; kind: InteractiveKind }[] = [];
  for (const element of input.elements) {
    if (element.hidden) continue;
    const kind = interactiveKindOf(element);
    if (kind === null || hasUsableAccessibleNameV1(element.accessibleName)) continue;
    unnamed.push({ element, kind });
  }
  if (unnamed.length === 0) return evaluatedPassOutcome();
  const links = unnamed.filter((item) => item.kind === "link").length;
  const buttons = unnamed.length - links;
  return evaluatedIssueOutcome(
    "link_or_button_name_missing",
    sampleCandidatesV1(unnamed.map((item) => item.element)),
    { links, buttons },
  );
}

export function interactiveKindOf(element: PublicAuditAccessibilityElementV1): InteractiveKind | null {
  const role = attributeValueV1(element, "role")?.trim().toLowerCase();
  const inputButton = element.tag === "input" && attributeValueV1(element, "type")?.trim().toLowerCase() === "button";
  if (element.tag === "button" || role === "button" || inputButton) return "button";
  if ((element.tag === "a" && attributeValueV1(element, "href") !== undefined) || role === "link") return "link";
  return null;
}
