/**
 * Señales de página de una carga para el reconocedor de cookies (dictamen 21, L8; decidido por el abogado).
 * «Didomi operativo» exige SDK operativo (ver `privacy-didomi-evidence.ts`); una petición a `*.didomi.io` no basta.
 * Función pura.
 */
import type { PrivacyTrackerPageContext } from "./privacy-tracker-catalog-types.js";
import { didomiPageSignals, type DidomiSdkObservation } from "./privacy-didomi-evidence.js";

export function detectPageContext(didomiSdk: DidomiSdkObservation | null): PrivacyTrackerPageContext {
  return Object.freeze({ signals: Object.freeze([...didomiPageSignals(didomiSdk)]) });
}
