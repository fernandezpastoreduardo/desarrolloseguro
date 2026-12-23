/**
 * Tipos del cruce entre la política de cookies del sitio y las cookies observadas (CP4 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookie-policy-evidence.md).
 *
 * Cuatro dimensiones independientes (dictamen #11, sección 10.3): `declaredPurpose`, `observedBehavior`,
 * `verifiedPurpose` y `legalClassification`. La política nunca produce `legalClassification` por sí sola.
 *
 * Salida tipada y sin texto: no contiene fragmentos de la política, citas, URLs, puntuación ni texto publicable.
 */
import type { PrivacyTrackerCategory, PrivacyTrackerCookieBasis } from "./privacy-tracker-catalog-types.js";
import type { PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";
import type { NonExemptCookieCategory } from "./public-audit-non-exempt-cookie-categories.js";

/**
 * Cookie observada en la primera carga limpia, en la fase `before_consent` y el checkpoint `initial` (R11).
 * Quien llama garantiza esa procedencia: este módulo no observa nada.
 */
export type PreChoiceCookieObservation = {
  readonly name: string;
  readonly domain: string;
};

/** Coincidencia de una cookie con un proveedor curado del catálogo de rastreadores. */
export type CatalogCookieMatch = {
  readonly providerId: string;
  /** Sin `technical`: una cookie técnica exenta no se cruza con la política (dictamen 20). */
  readonly category: Exclude<PrivacyTrackerCategory, "technical">;
  readonly basis: PrivacyTrackerCookieBasis;
};

/** Finalidad declarada por el titular en la política (solo atribución documental, dictamen #11, 10.1). */
export type DeclaredPurpose =
  | { readonly status: "declared"; readonly category: PolicyCookieCategory }
  /** El mismo nombre aparece bajo varias categorías de la política: declaración contradictoria. */
  | { readonly status: "ambiguous"; readonly categories: readonly PolicyCookieCategory[] }
  | { readonly status: "not_declared" }
  | { readonly status: "policy_not_read" };

/** Comportamiento técnicamente observado: la instalación antes de elegir en la primera carga limpia. */
export type ObservedBehavior = { readonly status: "installed_before_choice" };

/** Finalidad acreditada por evidencias: solo la coincidencia con un proveedor curado del catálogo. */
export type VerifiedPurpose =
  | {
      readonly status: "catalog_match";
      readonly category: PrivacyTrackerCategory;
      readonly providerId: string;
      readonly basis: PrivacyTrackerCookieBasis;
    }
  | { readonly status: "not_verified" };

/** Discrepancia entre la categoría declarada por la política y la categoría del catálogo (informativa). */
export type PolicyDiscrepancy = {
  readonly kind: "declared_category_differs_from_catalog";
  readonly declaredCategories: readonly PolicyCookieCategory[];
  readonly catalogCategory: PrivacyTrackerCategory;
};

/**
 * Clasificación jurídica derivada de reglas. `indeterminate` cubre la política como única fuente (pendiente de la
 * decisión P-C del dictamen #11) y las declaraciones contradictorias. `unrecognized` es una cookie sin base de
 * clasificación: no cuenta y no genera hallazgo.
 */
export type LegalClassification =
  | { readonly status: "non_exempt"; readonly category: NonExemptCookieCategory }
  | {
      readonly status: "indeterminate";
      readonly reason: "policy_only_pending_decision" | "policy_ambiguous";
    }
  | { readonly status: "unrecognized" };

export type CookieCrossCheck = {
  readonly name: string;
  readonly declaredPurpose: DeclaredPurpose;
  readonly observedBehavior: ObservedBehavior;
  readonly verifiedPurpose: VerifiedPurpose;
  readonly legalClassification: LegalClassification;
  readonly discrepancy: PolicyDiscrepancy | null;
};

export type CookiePolicyCrossCheck = {
  /** `false` cuando la política no se leyó: el catálogo es la única fuente y el resto no cambia (decisión 5). */
  readonly policyRead: boolean;
  /** Un resultado por observación, en el mismo orden de entrada. */
  readonly cookies: readonly CookieCrossCheck[];
};
