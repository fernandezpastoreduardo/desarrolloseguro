/**
 * Atribución de finalidades en la tabla de tecnologías (dictamen #13, 1.c). Cada fila distingue la finalidad
 * declarada por el sitio de la verificada, y la tabla lleva un único descargo.
 */
import { COOKIE_CATEGORY_LABELS } from "./public-audit-v2-cookie-policy-copy-labels.js";
import { COOKIE_POLICY_TABLE_TEXTS } from "./public-audit-v2-cookie-policy-copy-texts.js";
import type { PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";

/** Origen de la finalidad declarada. Otros documentos (privacidad, CMP) usan la expresión genérica. */
export type CookiePolicyTableSource = "cookie_policy" | "other_document";

export type CookiePolicyTableRow = {
  readonly attribution: string;
  readonly verificationStatus: string;
  readonly source: string;
};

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
  const prefix =
    source === "cookie_policy"
      ? COOKIE_POLICY_TABLE_TEXTS.attributionCookiePolicy
      : COOKIE_POLICY_TABLE_TEXTS.attributionGeneric;
  return Object.freeze({
    attribution: `${prefix}: ${COOKIE_CATEGORY_LABELS[category]}.`,
    verificationStatus: COOKIE_POLICY_TABLE_TEXTS.verificationStatus,
    source: COOKIE_POLICY_TABLE_TEXTS.source,
  });
}
