/**
 * Diferencia entre la finalidad declarada y la clasificación de referencia (dictamen n.º 14, 2; spec de cookies,
 * 17.4). Es un hallazgo informativo: 0 puntos, sin tope y sin cuantía. Se publica solo con fuente de referencia
 * verificable y finalidad declarada inequívoca. Una coincidencia débil o genérica queda solo en registro interno, y
 * una coincidencia solo por nombre no se admite como evidencia de asociación.
 */
import type { PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";
import { COOKIE_CATEGORY_LABELS } from "./public-audit-v2-cookie-policy-copy-labels.js";
import { copyWithLabel } from "./public-audit-v2-cookie-policy-copy.js";
import type { CookiePolicyCopy } from "./public-audit-v2-cookie-policy-copy-types.js";
import { COOKIE_POLICY_COPY_TEXTS } from "./public-audit-v2-cookie-policy-copy-texts.js";

/** Evidencia de la coincidencia entre la cookie del sitio y la tecnología del catálogo de referencia. */
export type CatalogDifferenceEvidence = {
  /** `name_only`: coincidencia solo por nombre, sin dominio. No se admite como evidencia de asociación. */
  readonly matchBasis: "name_and_domain" | "name_only";
  /** `weak_or_generic`: nombre genérico o posibilidad razonable de confusión entre tecnologías. */
  readonly matchStrength: "specific" | "weak_or_generic";
  readonly referenceSourceVerified: boolean;
  readonly declaredPurposeUnambiguous: boolean;
};

/**
 * - `publishable`: se publica el texto con la categoría de referencia.
 * - `internal_only`: se registra solo a nivel interno; no se publica.
 * - `not_admitted`: no se registra como diferencia.
 */
export type CatalogDifferenceResult =
  | { readonly disposition: "publishable"; readonly copy: CookiePolicyCopy }
  | { readonly disposition: "internal_only"; readonly copy: null }
  | { readonly disposition: "not_admitted"; readonly copy: null };

const REFERENCE_CATEGORY_PLACEHOLDER = "[categoría de referencia]";

export function catalogDifferenceCopy(
  referenceCategory: PolicyCookieCategory,
  evidence: CatalogDifferenceEvidence,
): CatalogDifferenceResult {
  if (evidence.matchBasis === "name_only") {
    return Object.freeze({ disposition: "not_admitted", copy: null });
  }
  if (evidence.matchStrength === "weak_or_generic") {
    return Object.freeze({ disposition: "internal_only", copy: null });
  }
  if (!evidence.referenceSourceVerified || !evidence.declaredPurposeUnambiguous) {
    // Asociación documental sin fuente verificable o sin finalidad declarada inequívoca: solo registro interno.
    return Object.freeze({ disposition: "internal_only", copy: null });
  }
  return Object.freeze({
    disposition: "publishable",
    copy: copyWithLabel(
      COOKIE_POLICY_COPY_TEXTS.catalogDifference,
      REFERENCE_CATEGORY_PLACEHOLDER,
      COOKIE_CATEGORY_LABELS[referenceCategory],
    ),
  });
}
