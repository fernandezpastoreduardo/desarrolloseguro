/**
 * Lectura de los controles de consentimiento de una carga para la etapa (T2a; D8 y dictamen #14, 14.1). Envuelve el
 * detector ya implementado y devuelve solo clases y recuentos: nunca nombres, textos ni identificadores DOM.
 */
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import type { ConsentStageLoadObservation } from "./public-audit-v2-consent-stage-observation-types.js";
import type { ConsentControlClass } from "./public-audit-v2-consent-stage-types.js";

export type ConsentStageControlReading = {
  readonly consentControls: readonly ConsentControlClass[];
  readonly contextlessConsentControls: number;
};

export function readConsentStageControls(
  load: Pick<ConsentStageLoadObservation, "controlNodes" | "viewport">,
): ConsentStageControlReading {
  const analysis = analyzePublicAuditV2ConsentControls(load.controlNodes, load.viewport);
  return Object.freeze({
    consentControls: Object.freeze([...analysis.classes]),
    contextlessConsentControls: analysis.contextlessConsentControls,
  });
}
