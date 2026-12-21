/**
 * Fixtures sintéticas de la etapa de consentimiento «no aplica» (NA1). Sin red ni navegador: cada carga es ya la lectura
 * reducida que produciría el llamador. Los escenarios de referencia (grumphya.com, desarrolloseguro.org) son documentales.
 */
import type { NonExemptCookieCount } from "./public-audit-non-exempt-cookies-classifier.js";
import type { ConsentStageInput, ConsentStageLoadInput } from "./public-audit-v2-consent-stage-types.js";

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

/**
 * Escenario desarrolloseguro.org: solo cookies propias técnicas exentas, que el catálogo no reconoce como no exentas.
 * Si hubiera cookies propias no reconocidas, darían indeterminate (U2 resuelto, dictamen #12, 3.b).
 */
export function desarrolloseguroInput(): ConsentStageInput {
  return grumphyaInput();
}

export function withLoads(
  first: ConsentStageLoadInput,
  second: ConsentStageLoadInput,
  overrides: Partial<Omit<ConsentStageInput, "loads">> = {},
): ConsentStageInput {
  return { captureLocation: "EU", cookiePolicy: "read", ...overrides, loads: [first, second] };
}
