/**
 * Atribución de finalidades en la tabla de tecnologías (dictamen #13, 1.c; atribuciones con dos puntos y fuentes
 * identificadas del dictamen #14, 1.c). Cada fila distingue la finalidad declarada por el sitio de la verificada, y la
 * tabla lleva un único descargo.
 */
import { COOKIE_CATEGORY_LABELS } from "./public-audit-v2-cookie-policy-copy-labels.js";
import { COOKIE_POLICY_TABLE_TEXTS } from "./public-audit-v2-cookie-policy-copy-texts.js";
import type { PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";

/**
 * Documento del que procede la finalidad declarada. `cookie_policy`, `privacy_policy` y `consent_manager` solo se
 * usan con la fuente efectivamente localizada; `other_document` usa la fórmula genérica.
 */
export type CookiePolicyTableSource = "cookie_policy" | "privacy_policy" | "consent_manager" | "other_document";

export type CookiePolicyTableRow = {
  readonly attribution: string;
  readonly verificationStatus: string;
  readonly source: string;
};

const ATTRIBUTION_BY_SOURCE: Readonly<Record<CookiePolicyTableSource, string>> = Object.freeze({
  cookie_policy: COOKIE_POLICY_TABLE_TEXTS.attributionCookiePolicy,
  privacy_policy: COOKIE_POLICY_TABLE_TEXTS.attributionPrivacyPolicy,
  consent_manager: COOKIE_POLICY_TABLE_TEXTS.attributionConsentManager,
  other_document: COOKIE_POLICY_TABLE_TEXTS.attributionGeneric,
});

/** Encabezado de la columna de finalidad declarada y descargo único de la tabla. */
export function cookiePolicyTableHeader(): { readonly column: string; readonly disclaimer: string } {
  return Object.freeze({
    column: COOKIE_POLICY_TABLE_TEXTS.declaredPurposeColumn,
    disclaimer: COOKIE_POLICY_TABLE_TEXTS.disclaimer,
  });
}

/** Filas de atribución de una finalidad declarada: atribución, estado de verificación y fuente. */
export function cookiePolicyTableRow(
  source: CookiePolicyTableSource,
  category: PolicyCookieCategory,
): CookiePolicyTableRow {
  return Object.freeze({
    attribution: `${ATTRIBUTION_BY_SOURCE[source]} ${COOKIE_CATEGORY_LABELS[category]}.`,
    verificationStatus: COOKIE_POLICY_TABLE_TEXTS.verificationStatus,
    source: COOKIE_POLICY_TABLE_TEXTS.source,
  });
}
