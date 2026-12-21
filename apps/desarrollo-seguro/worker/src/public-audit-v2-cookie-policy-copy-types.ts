/**
 * Tipos de los textos publicables sobre cookies y política de cookies (CP5 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookie-policy-evidence.md).
 *
 * Un texto es un título opcional y uno o varios párrafos literales. Los marcadores entre corchetes de los textos
 * (`[categoría declarada]`, `[categoría]`) solo se sustituyen por etiquetas cerradas de `cookie-policy-copy-labels`.
 */
import type { PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";

/** Texto literal tal como aparece en el dictamen. Puede contener marcadores sin sustituir. */
export type CookiePolicyCopyText = {
  readonly title: string | null;
  readonly paragraphs: readonly string[];
};

/** Texto listo para publicar: marcadores ya sustituidos. */
export type CookiePolicyCopy = CookiePolicyCopyText;

/**
 * Situación que pide un texto aprobado. Cada variante corresponde a un resultado tipado de CP4 o a un estado de etapa.
 * Ninguna variante admite texto libre: solo categorías cerradas y banderas.
 */
export type CookiePolicyCopyRequest =
  /** Candidato a incumplimiento: no se ha localizado información sobre cookies (dictamen #11, sección 1). */
  | { readonly kind: "information_not_located" }
  /** Estado «No aplica» de la comprobación (dictamen #11, sección 2). */
  | { readonly kind: "not_applicable" }
  /** Atribución documental de una declaración del sitio web (dictamen #11, sección 3). */
  | { readonly kind: "declared_information" }
  /** Cookie no reconocida por el catálogo y declarada como técnica o necesaria (dictamen #12, 1.a). */
  | { readonly kind: "declared_technical" }
  /**
   * Cookie no reconocida y declarada como analítica, publicitaria o de seguimiento (dictamen #12, 1.b).
   * `withoutAffirmativeConsent` elige la variante para instalación antes de cualquier elección o tras rechazar.
   */
  | {
      readonly kind: "declared_purpose";
      readonly category: PolicyCookieCategory;
      readonly withoutAffirmativeConsent: boolean;
    }
  /** Discrepancia documental: el sitio declara técnica una tecnología que el catálogo clasifica (dictamen #12, 1.c). */
  | { readonly kind: "documented_discrepancy"; readonly catalogCategory: PolicyCookieCategory }
  /** Discrepancia acreditada entre la información publicada y el comportamiento observado (dictamen #12, 1.c). */
  | { readonly kind: "proven_discrepancy" }
  /**
   * Información insuficiente acreditada (dictamen #12, 2.b). El texto necesita el marcador
   * `[información concreta omitida]` y todavía no hay lista cerrada aprobada para rellenarlo: la función devuelve `null`.
   */
  | { readonly kind: "insufficient_information_proven" }
  /** Política localizada pero no accesible o no procesable (dictamen #12, 2.c). */
  | { readonly kind: "policy_not_processable" }
  /** Cookie propia desconocida y no declarada (dictamen #12, 3.b). */
  | { readonly kind: "own_cookie_unknown" }
  /** Descargo de clasificación por dominio (dictamen #12, 3.a). */
  | { readonly kind: "domain_classification_disclaimer" };
