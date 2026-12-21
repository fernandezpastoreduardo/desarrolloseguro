/**
 * Selección pura de textos publicables sobre cookies (CP5). Dada una situación tipada devuelve el texto aprobado
 * con sus marcadores sustituidos por etiquetas cerradas, o `null` si no existe texto aprobado para esa situación.
 *
 * No usa modelos de lenguaje, no genera texto nuevo ni recibe texto libre: solo literales de
 * `public-audit-v2-cookie-policy-copy-texts.ts`, omisiones de `public-audit-v2-cookie-policy-copy-omissions.ts` y
 * etiquetas de `public-audit-v2-cookie-policy-copy-labels.ts`. No se conecta al informe ni a la puntuación.
 */
import { COOKIE_CATEGORY_LABELS } from "./public-audit-v2-cookie-policy-copy-labels.js";
import { insufficientInformationCopy } from "./public-audit-v2-cookie-policy-copy-omissions.js";
import type {
  CookiePolicyCopy,
  CookiePolicyCopyRequest,
  CookiePolicyCopyText,
} from "./public-audit-v2-cookie-policy-copy-types.js";
import {
  COOKIE_POLICY_COPY_TEXTS,
  UNREAD_POLICY_COPY_TEXTS,
} from "./public-audit-v2-cookie-policy-copy-texts.js";

const CATEGORY_PLACEHOLDER = "[categoría declarada]";

/**
 * Copia del texto aprobado. Si se indica etiqueta, sustituye el marcador de categoría en título y párrafos;
 * los textos sin marcador no la necesitan.
 */
function copyOf(text: CookiePolicyCopyText, label: string | null = null): CookiePolicyCopy {
  const fill = (value: string): string => (label === null ? value : value.replaceAll(CATEGORY_PLACEHOLDER, label));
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

function unreadPolicyCopy(
  request: Extract<CookiePolicyCopyRequest, { kind: "policy_unread" }>,
): CookiePolicyCopy | null {
  switch (request.state) {
    case "unsupported_format":
      return copyOf(COOKIE_POLICY_COPY_TEXTS.policyNotProcessable);
    case "access_restricted":
      // El texto que atribuye la restricción al sitio no está aprobado: sin él no se publica nada.
      return request.attributableToSite ? null : copyOf(UNREAD_POLICY_COPY_TEXTS.access_restricted);
    default:
      return copyOf(UNREAD_POLICY_COPY_TEXTS[request.state]);
  }
}
