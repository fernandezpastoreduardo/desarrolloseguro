/**
 * Candidatos de evidencia de una comprobación de accesibilidad. Solo identificación técnica: etiqueta, posición y
 * nombres de atributo, nunca valores. El fragmento es la etiqueta mínima, sin texto del usuario.
 */
import type { PublicAuditAccessibilityCandidateV1 } from "@desarrolloseguro/core/public-audit-accessibility-load-v1";
import type { PublicAuditAccessibilityElementV1 } from "./public-audit-v2-accessibility-check-input.js";

/**
 * Muestra máxima de candidatos por carga. Refleja la cota de validación del contrato core (`MAX_CANDIDATES`); el
 * recuento publicado sigue siendo el total, no la muestra.
 */
export const MAX_ACCESSIBILITY_CHECK_CANDIDATE_SAMPLE_V1 = 500;

export function candidateForElementV1(element: PublicAuditAccessibilityElementV1): PublicAuditAccessibilityCandidateV1 {
  return candidateFor(element.tag, element.position, Object.keys(element.attributes));
}

/** Candidato para un elemento sin entrada propia (p. ej. `html`, `head`) o cuando solo se conocen sus datos. */
export function candidateFor(tag: string, position: number, attributeNames: readonly string[]): PublicAuditAccessibilityCandidateV1 {
  return {
    element: { tag, position, attributeNames: [...attributeNames] },
    fragment: `<${tag}>`,
  };
}

/** Muestra acotada de candidatos a partir de los elementos incidentes, en orden de documento. */
export function sampleCandidatesV1(elements: readonly PublicAuditAccessibilityElementV1[]): PublicAuditAccessibilityCandidateV1[] {
  return elements.slice(0, MAX_ACCESSIBILITY_CHECK_CANDIDATE_SAMPLE_V1).map(candidateForElementV1);
}
