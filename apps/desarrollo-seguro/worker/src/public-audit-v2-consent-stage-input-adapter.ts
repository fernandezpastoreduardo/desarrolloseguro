/**
 * Adaptador de la observación completa de la etapa: dos cargas y política de cookies → `ConsentStageInput` para
 * `decideConsentStage` (T2a, sección 9 Q1 de `public-audit-v2-mvp-integration.md`).
 *
 * La ubicación de captura es el supuesto del MVP `PUBLIC_AUDIT_V2_CAPTURE_LOCATION` (`"EU"`), no una medición: la IP de
 * salida no se mide en el MVP. No se conecta al procesador (eso es T3).
 */
import { PUBLIC_AUDIT_V2_CAPTURE_LOCATION } from "./public-audit-v2-notice-two-loads-compare.js";
import { adaptConsentStageLoad } from "./public-audit-v2-consent-stage-load-adapter.js";
import type { ConsentStageObservation } from "./public-audit-v2-consent-stage-observation-types.js";
import type { ConsentStageInput } from "./public-audit-v2-consent-stage-types.js";
import type { TrackerCookieRecognizer } from "./privacy-tracker-catalog.js";
import { withStablePreferences } from "./public-audit-v2-preference-stability.js";

export function adaptConsentStageObservation(
  observation: ConsentStageObservation,
  recognizer: TrackerCookieRecognizer,
): ConsentStageInput {
  const [first, second] = withStablePreferences(observation.loads);
  const policy = observation.cookiePolicy;
  return {
    captureLocation: PUBLIC_AUDIT_V2_CAPTURE_LOCATION,
    cookiePolicy: policy.state,
    loads: [adaptConsentStageLoad(first, policy, recognizer), adaptConsentStageLoad(second, policy, recognizer)],
  };
}
