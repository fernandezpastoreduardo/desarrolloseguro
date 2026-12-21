/**
 * Reglas puras de cruce por cookie (CP4, criterios 1 a 6 y decisiones de dictamen #11, 10.3).
 *
 * Orden de prevalencia:
 * 1. Si el catálogo reconoce la cookie, su categoría define `legalClassification` (decisión 6).
 * 2. Si no la reconoce, la política no clasifica sola: la cookie queda `indeterminate` (declarada una sola vez,
 *    pendiente de P-C) o `unrecognized` (sin declaración). Nunca cuenta como no exenta por la política.
 * 3. Una declaración de la política que no coincide con la categoría del catálogo se registra como discrepancia
 *    informativa, sin efecto en la clasificación.
 *
 * Módulo sin catálogo ni red: recibe la coincidencia ya resuelta y las categorías declaradas.
 */
import { nonExemptCategoryOf } from "./public-audit-non-exempt-cookie-categories.js";
import type { PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";
import type {
  CatalogCookieMatch,
  CookieCrossCheck,
  DeclaredPurpose,
  LegalClassification,
  PolicyDiscrepancy,
  VerifiedPurpose,
} from "./public-audit-v2-cookie-policy-cross-check-types.js";

/**
 * Finalidad declarada a partir de las categorías de la política para un nombre exacto.
 * `null` significa que la política no se leyó.
 */
export function declaredPurposeOf(declaredCategories: readonly PolicyCookieCategory[] | null): DeclaredPurpose {
  if (declaredCategories === null) {
    return { status: "policy_not_read" };
  }
  const [first, ...rest] = declaredCategories;
  if (first === undefined) {
    return { status: "not_declared" };
  }
  if (rest.length === 0) {
    return { status: "declared", category: first };
  }
  return { status: "ambiguous", categories: declaredCategories };
}

/**
 * Clasificación cuando el catálogo no reconoce la cookie. La política no clasifica sola: una declaración única
 * queda `indeterminate` (decisión P-C pendiente), una contradictoria también, y la ausencia de declaración
 * deja la cookie `unrecognized`.
 */
export function classificationWithoutCatalog(declaredPurpose: DeclaredPurpose): LegalClassification {
  switch (declaredPurpose.status) {
    case "declared":
      return { status: "indeterminate", reason: "policy_only_pending_decision" };
    case "ambiguous":
      return { status: "indeterminate", reason: "policy_ambiguous" };
    case "not_declared":
    case "policy_not_read":
      return { status: "unrecognized" };
  }
}

/**
 * Discrepancia entre las categorías declaradas y la categoría del catálogo. Solo existe si la política declara
 * la cookie y ninguna de sus categorías coincide con la del catálogo.
 */
export function discrepancyOf(
  catalogCategory: CatalogCookieMatch["category"],
  declaredCategories: readonly PolicyCookieCategory[] | null,
): PolicyDiscrepancy | null {
  if (declaredCategories === null || declaredCategories.length === 0) {
    return null;
  }
  if (declaredCategories.includes(catalogCategory)) {
    return null;
  }
  return { kind: "declared_category_differs_from_catalog", declaredCategories, catalogCategory };
}

/**
 * Cruce completo de una cookie observada. `match` es la coincidencia del catálogo o `null` si no reconoce la cookie;
 * `declaredCategories` son las categorías de la política para ese nombre exacto, o `null` si la política no se leyó.
 */
export function crossCheckCookie(
  name: string,
  match: CatalogCookieMatch | null,
  declaredCategories: readonly PolicyCookieCategory[] | null,
): CookieCrossCheck {
  const declaredPurpose = declaredPurposeOf(declaredCategories);
  if (match === null) {
    return {
      name,
      declaredPurpose,
      observedBehavior: { status: "installed_before_choice" },
      verifiedPurpose: { status: "not_verified" },
      legalClassification: classificationWithoutCatalog(declaredPurpose),
      discrepancy: null,
    };
  }
  const category = nonExemptCategoryOf(match.category);
  if (category === null) {
    throw new Error(`Categoría de catálogo sin tratamiento de no exención: ${match.category}`);
  }
  const verifiedPurpose: VerifiedPurpose = {
    status: "catalog_match",
    category: match.category,
    providerId: match.providerId,
    basis: match.basis,
  };
  return {
    name,
    declaredPurpose,
    observedBehavior: { status: "installed_before_choice" },
    verifiedPurpose,
    legalClassification: { status: "non_exempt", category },
    discrepancy: discrepancyOf(match.category, declaredCategories),
  };
}
