/**
 * Selección pura de textos publicables sobre cookies (CP5). Dada una situación tipada devuelve el texto aprobado
 * con sus marcadores sustituidos por etiquetas cerradas, o `null` si no existe texto aprobado para esa situación.
 *
 * No usa modelos de lenguaje, no genera texto nuevo ni recibe texto libre: solo literales de
 * `public-audit-v2-cookie-policy-copy-texts.ts` y etiquetas de `public-audit-v2-cookie-policy-copy-labels.ts`.
 * No se conecta al informe ni a la puntuación.
 */
import { COOKIE_CATEGORY_LABELS } from "./public-audit-v2-cookie-policy-copy-labels.js";
import type {
  CookiePolicyCopy,
  CookiePolicyCopyRequest,
  CookiePolicyCopyText,
} from "./public-audit-v2-cookie-policy-copy-types.js";
import { COOKIE_POLICY_COPY_TEXTS } from "./public-audit-v2-cookie-policy-copy-texts.js";

const CATEGORY_PLACEHOLDERS = ["[categoría declarada]", "[categoría]"] as const;

/**
 * Copia del texto aprobado. Si se indica etiqueta, sustituye los marcadores de categoría en título y párrafos;
 * los textos sin marcadores de categoría no la necesitan.
 */
function copyOf(text: CookiePolicyCopyText, label: string | null = null): CookiePolicyCopy {
  const fill = (value: string): string =>
    label === null
      ? value
      : CATEGORY_PLACEHOLDERS.reduce((result, placeholder) => result.replace(placeholder, label), value);
  return Object.freeze({
    title: text.title === null ? null : fill(text.title),
    paragraphs: Object.freeze(text.paragraphs.map(fill)),
  });
}

/** Devuelve el texto aprobado para la situación, o `null` si no hay texto aprobado para ella. */
export function cookiePolicyCopyFor(request: CookiePolicyCopyRequest): CookiePolicyCopy | null {
  switch (request.kind) {
    case "information_not_located":
      return copyOf(COOKIE_POLICY_COPY_TEXTS.informationNotLocated);
    case "not_applicable":
      return copyOf(COOKIE_POLICY_COPY_TEXTS.notApplicable);
    case "declared_information":
      return copyOf(COOKIE_POLICY_COPY_TEXTS.declaredInformation);
    case "declared_technical":
      return copyOf(COOKIE_POLICY_COPY_TEXTS.declaredTechnical);
    case "declared_purpose":
      return request.withoutAffirmativeConsent
        ? copyOf(COOKIE_POLICY_COPY_TEXTS.declaredPurposeWithoutAffirmativeConsent)
        : copyOf(COOKIE_POLICY_COPY_TEXTS.declaredPurpose, COOKIE_CATEGORY_LABELS[request.category]);
    case "documented_discrepancy":
      return copyOf(
        COOKIE_POLICY_COPY_TEXTS.documentedDiscrepancy,
        COOKIE_CATEGORY_LABELS[request.catalogCategory],
      );
    case "proven_discrepancy":
      return copyOf(COOKIE_POLICY_COPY_TEXTS.provenDiscrepancy);
    case "insufficient_information_proven":
      // Pendiente: el marcador [información concreta omitida] no tiene lista cerrada aprobada. Sin ella no se rellena.
      return null;
    case "policy_not_processable":
      return copyOf(COOKIE_POLICY_COPY_TEXTS.policyNotProcessable);
    case "own_cookie_unknown":
      return copyOf(COOKIE_POLICY_COPY_TEXTS.ownCookieUnknown);
    case "domain_classification_disclaimer":
      return copyOf(COOKIE_POLICY_COPY_TEXTS.domainClassificationDisclaimer);
  }
}
