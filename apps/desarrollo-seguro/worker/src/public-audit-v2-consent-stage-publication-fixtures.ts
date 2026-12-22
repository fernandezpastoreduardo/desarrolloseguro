/**
 * Fixtures sintéticas del glue de la etapa de consentimiento (T2b-4). Sin red ni navegador. Los nombres de cookies y textos de
 * control son ficticios.
 */
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import type { ConsentStageObservation } from "./public-audit-v2-consent-stage-observation-types.js";
import type { ConsentStagePublicationInput } from "./public-audit-v2-consent-stage-publication-types.js";

/** Control `ambiguous` (sin contexto propio: solo cuenta si su mecanismo se corrobora). */
export function ambiguousControl(mechanismKey: string | null = null): PublicAuditV2ConsentControlNode {
  return { role: "button", text: "OK", consentContainer: null, mechanismKey };
}

/** Control de rechazo con contexto de consentimiento en un mecanismo dado. */
export function rejectControlIn(mechanismKey: string | null = null): PublicAuditV2ConsentControlNode {
  return { role: "button", text: "Rechazar", consentContainer: true, mechanismKey };
}

/** Control de configurar con contexto en un mecanismo dado. */
export function configureControlIn(mechanismKey: string | null = null): PublicAuditV2ConsentControlNode {
  return { role: "button", text: "Configurar", consentContainer: true, mechanismKey };
}

/**
 * Convierte la observación de T2a en la entrada del glue: quita `ambiguousCorroborated`, que el glue calcula. Así las pruebas
 * no pueden fijar la corroboración desde fuera.
 */
export function publicationInputOf(observation: ConsentStageObservation): ConsentStagePublicationInput {
  return {
    loads: [withoutCorroboration(observation.loads[0]), withoutCorroboration(observation.loads[1])],
    cookiePolicy: observation.cookiePolicy,
  };
}

function withoutCorroboration(load: ConsentStageObservation["loads"][0]): ConsentStagePublicationInput["loads"][0] {
  const entries = Object.entries(load).filter(([key]) => key !== "ambiguousCorroborated");
  return Object.fromEntries(entries) as ConsentStagePublicationInput["loads"][0];
}
