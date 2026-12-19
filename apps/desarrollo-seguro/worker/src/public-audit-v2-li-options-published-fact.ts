import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { projectPublicAuditV2LiFact } from "./public-audit-v2-li-options-fact.js";

/** Hecho inicial de opciones LI que entra en el informe: solo el texto aprobado de F0. */
export type PublicAuditV2LiPublishedInitialFact = {
  phase: "F0";
  blockTitle: string;
  text: string;
};

/**
 * Hecho inicial publicable de una observación. Solo hay hecho si la lectura F0 se pidió y se observó, la proyección lo
 * declara publicable (hay al menos una opción activa y el contexto es limpio). Cada observación abre su propio contexto
 * de navegador antes de leer F0, así que el contexto siempre es limpio. F1 nunca se publica: no hay texto aprobado.
 */
export function publishedLegitimateInterestFactOf(
  observation: PublicAuditV2BrowserObservation,
): PublicAuditV2LiPublishedInitialFact | undefined {
  if (observation.status !== "observed" || observation.legitimateInterestOptions === undefined) return undefined;
  const fact = projectPublicAuditV2LiFact({
    phase: "F0",
    reading: observation.legitimateInterestOptions,
    cleanContext: true,
  });
  if (fact.publication.status !== "publishable") return undefined;
  return { phase: "F0", blockTitle: fact.publication.blockTitle, text: fact.publication.text };
}
