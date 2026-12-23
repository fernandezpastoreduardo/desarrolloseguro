/**
 * Lectura de cookies y claves de almacenamiento de una carga para la etapa de consentimiento (T2a; D5 y D10 de la spec
 * `public-audit-v2-consent-not-applicable.md`). Función pura: recibe la observación de la portada y el estado de la
 * política, y devuelve recuentos y declaraciones. No devuelve nombres, dominios ni valores.
 *
 * - D5: recuento de cookies y claves no exentas reconocidas por el catálogo (reutiliza el clasificador de la E4).
 * - D10: cookies y claves que el catálogo no reconoce, cada una con su declaración en la política. Con una política no
 *   leída (`disabled`, `located_unread` o `not_located`), la declaración es `undeclared` (sección 9, Q6).
 */
import type { TrackerCookieRecognizer } from "./privacy-tracker-catalog.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type {
  ConsentStageCookiePolicyObservation,
  ConsentStageKeyRef,
} from "./public-audit-v2-consent-stage-observation-types.js";
import type { UnrecognizedKeyDeclaration } from "./public-audit-v2-consent-stage-types.js";
import type { NonExemptCookieCount } from "./public-audit-non-exempt-cookies-classifier.js";
import { countNonExemptInstallations } from "./public-audit-v2-notice-two-loads-load-reading.js";
import { bindPageContext } from "./privacy-tracker-page-context.js";
import { detectPageContext } from "./privacy-page-signal-detector.js";

export type ConsentStageKeyReading = {
  readonly nonExempt: NonExemptCookieCount;
  readonly unrecognizedKeys: ReadonlyArray<{ readonly declaration: UnrecognizedKeyDeclaration }>;
};

/** `recognizer` es el catálogo del procesador: la única fuente de clasificación de la etapa (Q19). */
export function readConsentStageKeys(
  browser: PublicAuditV2BrowserObservation,
  cookiePolicy: ConsentStageCookiePolicyObservation,
  recognizer: TrackerCookieRecognizer,
): ConsentStageKeyReading {
  const site = browser.requestedHostname;
  // Señales de la propia carga (p. ej. SDK de Didomi): solo habilitan las entradas curadas que las exigen.
  const bound = bindPageContext(recognizer, detectPageContext(browser.thirdPartyRequests));
  const unrecognizedKeys = allKeyRefs(browser)
    .filter((key) => !bound.classifyTrackerCookie(key.name, key.domain, site).recognized)
    .map((key) => Object.freeze({ declaration: declarationOf(key, cookiePolicy) }));
  return Object.freeze({
    nonExempt: countNonExemptInstallations(browser, bound),
    unrecognizedKeys: Object.freeze(unrecognizedKeys),
  });
}

function allKeyRefs(browser: PublicAuditV2BrowserObservation): ConsentStageKeyRef[] {
  const cookies = browser.cookies.map((cookie) => ({ name: cookie.name, domain: cookie.domain }));
  const storage = browser.webStorage.map((entry) => ({ name: entry.keyName, domain: entry.hostname }));
  return [...cookies, ...storage];
}

function declarationOf(
  key: ConsentStageKeyRef,
  cookiePolicy: ConsentStageCookiePolicyObservation,
): UnrecognizedKeyDeclaration {
  switch (cookiePolicy.state) {
    case "read":
      return cookiePolicy.declarationOf(key);
    case "disabled":
    case "located_unread":
    case "not_located":
      return "undeclared";
  }
}
