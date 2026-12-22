/**
 * Selección pura de textos publicables sobre cookies (CP5). Dada una situación tipada devuelve el texto aprobado
 * con sus marcadores sustituidos por etiquetas cerradas, o `null` si no existe texto aprobado para esa situación.
 *
 * No usa modelos de lenguaje, no genera texto nuevo ni recibe texto libre: solo literales de
 * `public-audit-v2-cookie-policy-copy-texts.ts`, omisiones de `public-audit-v2-cookie-policy-copy-omissions.ts` y
 * etiquetas de `public-audit-v2-cookie-policy-copy-labels.ts`. No se conecta al informe ni a la puntuación. La
 * diferencia con el catálogo (dictamen #14, 2) vive en `public-audit-v2-cookie-policy-copy-catalog-difference.ts`.
 */
import { COOKIE_CATEGORY_LABELS } from "./public-audit-v2-cookie-policy-copy-labels.js";
import { insufficientInformationCopy } from "./public-audit-v2-cookie-policy-copy-omissions.js";
import type {
  CookiePolicyCopy,
  CookiePolicyCopyRequest,
  CookiePolicyCopyText,
} from "./public-audit-v2-cookie-policy-copy-types.js";
import {
  ACCESS_RESTRICTED_COPY_TEXTS,
  COOKIE_POLICY_COPY_TEXTS,
  UNREAD_POLICY_COPY_TEXTS,
} from "./public-audit-v2-cookie-policy-copy-texts.js";

const CATEGORY_PLACEHOLDER = "[categoría declarada]";

/**
 * Copia de un texto aprobado con un marcador sustituido por una etiqueta cerrada en título y párrafos. Sin
 * marcador (`placeholder` nulo) la copia es literal.
 */
export function copyWithLabel(
  text: CookiePolicyCopyText,
  placeholder: string | null = null,
  label: string | null = null,
): CookiePolicyCopy {
  const fill = (value: string): string =>
    placeholder === null || label === null ? value : value.replaceAll(placeholder, label);
  return Object.freeze({
    title: text.title === null ? null : fill(text.title),
    blocks: Object.freeze(
      text.paragraphs.map((paragraph) => Object.freeze({ kind: "paragraph" as const, text: fill(paragraph) })),
    ),
  });
}

function copyOf(text: CookiePolicyCopyText, label: string | null = null): CookiePolicyCopy {
  return copyWithLabel(text, label === null ? null : CATEGORY_PLACEHOLDER, label);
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
    case "declared_purpose": {
      const label = COOKIE_CATEGORY_LABELS[request.category];
      if (request.withoutAffirmativeConsent && "temporalSequenceProven" in request && request.temporalSequenceProven) {
        return copyOf(COOKIE_POLICY_COPY_TEXTS.declaredPurposeWithoutAffirmativeConsent, label);
      }
      return copyOf(COOKIE_POLICY_COPY_TEXTS.declaredPurpose, label);
    }
    case "proven_discrepancy":
      // Sin evidencia adicional no hay texto: la coincidencia de nombre y dominio no activa la discrepancia.
      return request.additionalEvidenceProven ? copyOf(COOKIE_POLICY_COPY_TEXTS.provenDiscrepancy) : null;
    case "insufficient_information_proven":
      return insufficientInformationCopy(request.omissions);
    case "policy_unread":
      return unreadPolicyCopy(request);
    case "own_cookie_unknown":
      return copyOf(COOKIE_POLICY_COPY_TEXTS.ownCookieUnknown);
    case "domain_classification_disclaimer":
      return copyOf(COOKIE_POLICY_COPY_TEXTS.domainClassificationDisclaimer);
  }
}

function unreadPolicyCopy(request: Extract<CookiePolicyCopyRequest, { kind: "policy_unread" }>): CookiePolicyCopy {
  switch (request.state) {
    case "unsupported_format":
      return copyOf(COOKIE_POLICY_COPY_TEXTS.unsupportedFormat);
    case "access_restricted":
      // Dictamen #14, 1.b: atribuible al sitio o de origen indeterminado. Ambos textos son de cero puntos.
      return request.attributableToSite
        ? copyOf(ACCESS_RESTRICTED_COPY_TEXTS.attributable)
        : copyOf(ACCESS_RESTRICTED_COPY_TEXTS.indeterminate);
    default:
      return copyOf(UNREAD_POLICY_COPY_TEXTS[request.state]);
  }
}
