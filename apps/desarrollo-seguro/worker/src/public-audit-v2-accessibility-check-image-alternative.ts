/**
 * Comprobación `image_text_alternative_missing` (WCAG 2.2 1.1.1, A). Imágenes sin alternativa textual identificada.
 *
 * Elementos: `img` e `input type="image"` no ocultos. Un `alt=""` se trata como posiblemente decorativo y nunca es
 * incidencia. Variantes fijadas por la medición:
 * - `text_alternative`: el nombre accesible debe existir y provenir de alt, aria-label, aria-labelledby o title.
 * - `alt_attribute_only`: solo cuenta el atributo `alt`; su ausencia es la incidencia.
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
  IMAGE_NAME_SOURCES_V1,
} from "./public-audit-v2-accessibility-check-element.js";
import type {
  PublicAuditAccessibilityElementV1,
  PublicAuditAccessibilityImageCheckInputV1,
  PublicAuditAccessibilityImageVariantInputV1,
} from "./public-audit-v2-accessibility-check-input.js";

export function checkPublicAuditV2AccessibilityImageAlternatives(
  input: PublicAuditAccessibilityImageCheckInputV1,
): PublicAuditAccessibilityCheckOutcomeV1 {
  if (input.observation.status === "blocked") {
    return blockedOutcome(input.observation.reasonCode, input.variant);
  }
  const missing = input.elements
    .filter(isImageElement)
    .filter((element) => !element.hidden)
    .filter((element) => hasMissingAlternative(element, input.variant));
  if (missing.length === 0) return evaluatedPassOutcome(input.variant);
  return evaluatedIssueOutcome(
    "image_text_alternative_missing",
    sampleCandidatesV1(missing),
    { images: missing.length },
    input.variant,
  );
}

function isImageElement(element: PublicAuditAccessibilityElementV1): boolean {
  if (element.tag === "img") return true;
  return element.tag === "input" && attributeValueV1(element, "type")?.toLowerCase() === "image";
}

function hasMissingAlternative(
  element: PublicAuditAccessibilityElementV1,
  variant: PublicAuditAccessibilityImageVariantInputV1,
): boolean {
  const alt = attributeValueV1(element, "alt");
  if (alt === "") return false;
  if (variant === "alt_attribute_only") return alt === undefined;
  return !(hasUsableAccessibleNameV1(element.accessibleName) && IMAGE_NAME_SOURCES_V1.includes(element.nameSource));
}
