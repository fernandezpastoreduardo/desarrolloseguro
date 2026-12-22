/**
 * Fixtures sintéticas de la etapa de consentimiento «no aplica» (NA1). Sin red ni navegador: cada carga es ya la lectura
 * reducida que produciría el llamador. Los escenarios de referencia (grumphya.com, desarrolloseguro.org) son documentales.
 */
import { countNonExemptCookies, type NonExemptCookieCount } from "./public-audit-non-exempt-cookies-classifier.js";
import type { ConsentStageInput, ConsentStageLoadInput } from "./public-audit-v2-consent-stage-types.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";

export const NO_NON_EXEMPT: NonExemptCookieCount = Object.freeze({
  total: 0,
  byCategory: Object.freeze({ analytics: 0, advertising: 0, heatmap: 0, social: 0 }),
});

/** Recuento de cookies no exentas reconocidas por el catálogo: `count` cookies en la categoría indicada. */
export function nonExemptWith(category: keyof NonExemptCookieCount["byCategory"], count = 1): NonExemptCookieCount {
  const byCategory = { ...NO_NON_EXEMPT.byCategory, [category]: count };
  return Object.freeze({ total: count, byCategory: Object.freeze(byCategory) });
}

/** Carga limpia y completa sin cookies no exentas, sin controles y sin terceros no reconocidos. */
export function cleanLoad(overrides: Partial<ConsentStageLoadInput> = {}): ConsentStageLoadInput {
  return {
    cleanProfile: true,
    passiveObservation: true,
    pageLoad: "complete",
    truncation: null,
    observationFailure: null,
    storageReadComplete: true,
    nonExempt: NO_NON_EXEMPT,
    unrecognizedKeys: [],
    consentControls: [],
    contextlessConsentControls: 0,
    ambiguousCorroborated: false,
    ...overrides,
  };
}

/**
 * Escenario grumphya.com: solo cookies técnicas (no reconocidas como no exentas), aviso informativo que enlaza la política
 * y ningún control de consentimiento. El aviso «Entendido» no es un control de consentimiento (U4), así que no se pasa.
 */
export function grumphyaInput(): ConsentStageInput {
  return {
    captureLocation: "EU",
    cookiePolicy: "read",
    loads: [cleanLoad(), cleanLoad()],
  };
}

/** Hostname del sitio propio de DesarrolloSeguro: sus cookies son de primera parte para el clasificador. */
const DESARROLLOSEGURO_HOSTNAME = "www.desarrolloseguro.org";

/** Cookies propias técnicas sintéticas: el catálogo no las reconoce, así que cuentan como no reconocidas para D5. */
const DESARROLLOSEGURO_TECHNICAL_COOKIES = [
  { name: "ds_session", domain: DESARROLLOSEGURO_HOSTNAME },
  { name: "ds_locale", domain: DESARROLLOSEGURO_HOSTNAME },
];

/**
 * Escenario desarrolloseguro.org: solo cookies propias técnicas exentas. Su recuento D5 sale del clasificador real con el
 * hostname propio, no de una copia del escenario de grumphya.com.
 */
export function desarrolloseguroInput(): ConsentStageInput {
  const nonExempt = countNonExemptCookies(DESARROLLOSEGURO_TECHNICAL_COOKIES, DESARROLLOSEGURO_HOSTNAME, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);
  return {
    captureLocation: "EU",
    cookiePolicy: "read",
    loads: [cleanLoad({ nonExempt }), cleanLoad({ nonExempt })],
  };
}

/**
 * Variante de desarrolloseguro.org con una cookie propia no reconocida por el catálogo y no declarada en la política
 * (dictamen #12, 3.b): la etapa da indeterminate con `unrecognized_undeclared`.
 */
export function desarrolloseguroWithUndeclaredCookieInput(): ConsentStageInput {
  const nonExempt = countNonExemptCookies(DESARROLLOSEGURO_TECHNICAL_COOKIES, DESARROLLOSEGURO_HOSTNAME, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);
  const unrecognizedKeys = [{ declaration: "undeclared" as const }];
  return {
    captureLocation: "EU",
    cookiePolicy: "read",
    loads: [cleanLoad({ nonExempt, unrecognizedKeys }), cleanLoad({ nonExempt, unrecognizedKeys })],
  };
}

export function withLoads(
  first: ConsentStageLoadInput,
  second: ConsentStageLoadInput,
  overrides: Partial<Omit<ConsentStageInput, "loads">> = {},
): ConsentStageInput {
  return { captureLocation: "EU", cookiePolicy: "read", ...overrides, loads: [first, second] };
}
