/**
 * Comprobación `form_field_name_missing` (WCAG 2.2 1.3.1, 3.3.2 y 4.1.2, A). Campos sin nombre accesible identificado.
 *
 * Campos: `input` (salvo `hidden`, `submit`, `button`, `reset` e `image`), `textarea` y `select`, no ocultos. Solo cuenta
 * como nombre el que proviene de una etiqueta asociada (`for` o anidada), `aria-label` o `aria-labelledby`; un
 * placeholder o un title no son alternativa identificada.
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
  FORM_FIELD_NAME_SOURCES_V1,
  hasUsableAccessibleNameV1,
} from "./public-audit-v2-accessibility-check-element.js";
import type {
  PublicAuditAccessibilityElementsCheckInputV1,
  PublicAuditAccessibilityElementV1,
} from "./public-audit-v2-accessibility-check-input.js";

/** Tipos de `input` que no son campos de formulario para esta comprobación. */
const NON_FIELD_INPUT_TYPES: ReadonlySet<string> = new Set(["hidden", "submit", "button", "reset", "image"]);

export function checkPublicAuditV2AccessibilityFormFieldNames(
  input: PublicAuditAccessibilityElementsCheckInputV1,
): PublicAuditAccessibilityCheckOutcomeV1 {
  if (input.observation.status === "blocked") return blockedOutcome(input.observation.reasonCode);
  const unnamed = input.elements
    .filter(isFormFieldElement)
    .filter((element) => !element.hidden)
    .filter((element) => !hasIdentifiedFieldName(element));
  if (unnamed.length === 0) return evaluatedPassOutcome();
  return evaluatedIssueOutcome("form_field_name_missing", sampleCandidatesV1(unnamed), { fields: unnamed.length });
}

export function isFormFieldElement(element: PublicAuditAccessibilityElementV1): boolean {
  if (element.tag === "textarea" || element.tag === "select") return true;
  if (element.tag !== "input") return false;
  const type = attributeValueV1(element, "type")?.toLowerCase() ?? "text";
  return !NON_FIELD_INPUT_TYPES.has(type);
}

function hasIdentifiedFieldName(element: PublicAuditAccessibilityElementV1): boolean {
  return hasUsableAccessibleNameV1(element.accessibleName) && FORM_FIELD_NAME_SOURCES_V1.includes(element.nameSource);
}
