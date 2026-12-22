/**
 * Validación de la entrada del glue de la etapa de consentimiento (T2b-4). Comprueba la forma que el tipo no puede garantizar
 * en tiempo de ejecución: dos cargas, nodos de control como lista y estado de política conocido. Lanza
 * `consent_stage_input_invalid` ante cualquier desvío; no corrige ni rellena valores.
 */
import { COOKIE_POLICY_STATES } from "./public-audit-v2-consent-stage-types.js";
import type { ConsentStagePublicationInput } from "./public-audit-v2-consent-stage-publication-types.js";

export function validateConsentStagePublicationInput(input: ConsentStagePublicationInput): ConsentStagePublicationInput {
  if (!Array.isArray(input.loads) || input.loads.length !== 2) throw invalid();
  for (const load of input.loads) {
    if (!isRecord(load) || !Array.isArray(load.controlNodes)) throw invalid();
  }
  const policy = input.cookiePolicy;
  if (!isRecord(policy) || !(COOKIE_POLICY_STATES as ReadonlyArray<unknown>).includes(policy.state)) throw invalid();
  if (policy.state === "read" && typeof policy.declarationOf !== "function") throw invalid();
  return input;
}

function invalid(): Error {
  return new Error("consent_stage_input_invalid");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
