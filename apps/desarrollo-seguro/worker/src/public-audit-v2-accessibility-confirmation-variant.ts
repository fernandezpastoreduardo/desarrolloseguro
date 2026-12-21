import type { PublicAuditAccessibilityCandidateV1, PublicAuditAccessibilityImageVariantV1 } from "@desarrolloseguro/core";

/** Atributos que aportan nombre accesible y que solo mira la variante de alternativa textual completa. */
const NAME_SOURCE_ATTRIBUTES: readonly string[] = ["aria-label", "aria-labelledby", "title"];

/**
 * Variante de una carga según sus candidatos de imágenes (decisión propia del agente, pendiente de aprobación): si
 * ningún candidato tiene fuentes de nombre distintas del atributo `alt`, la medición pudo ser de alternativa textual
 * completa; si alguno las tiene, solo puede haberse medido el atributo `alt`.
 */
export function imageVariantOfCandidatesV1(
  candidates: readonly PublicAuditAccessibilityCandidateV1[],
): PublicAuditAccessibilityImageVariantV1 {
  const hasNameSource = candidates.some((candidate) =>
    candidate.element.attributeNames.some((name) => NAME_SOURCE_ATTRIBUTES.includes(name)),
  );
  return hasNameSource ? "alt_attribute_only" : "text_alternative";
}

/**
 * Variante publicada de imágenes (decisión 2 del 2026-12-21): calculada sobre las cargas confirmantes. Si difiere entre
 * cargas, se usa la más favorable al sitio (`alt_attribute_only`). Sin cargas confirmantes, valor por defecto.
 */
export function imageVariantForConfirmingLoadsV1(
  loadsCandidates: readonly (readonly PublicAuditAccessibilityCandidateV1[])[],
): PublicAuditAccessibilityImageVariantV1 {
  if (loadsCandidates.length === 0) return "text_alternative";
  const variants = new Set(loadsCandidates.map(imageVariantOfCandidatesV1));
  return variants.size === 1 ? [...variants][0] as PublicAuditAccessibilityImageVariantV1 : "alt_attribute_only";
}
