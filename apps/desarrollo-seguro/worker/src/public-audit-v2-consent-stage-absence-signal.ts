/**
 * Señal interna `nonExemptCookiesBeforeChoice` de la etapa de consentimiento (spec de T5c, sección «Señal interna»).
 *
 * Valor del pipeline que alimenta la etapa de ausencia de la nota V3. No forma parte de `consentStage` publicado ni de
 * su validación de claves exactas. Se calcula antes de cualquier salida temprana de `decideConsentStage`:
 *   - `null`: no determinable (ubicación no declarada, primera carga o segunda con problema, cargas discordantes).
 *   - `true`: en ambas cargas concordantes hay cookies no exentas reconocidas antes de elegir.
 *   - `false`: en ambas cargas concordantes no hay ninguna.
 * Pura: no lee páginas ni publica nada.
 */
import { PUBLIC_AUDIT_V2_CAPTURE_LOCATION } from "./public-audit-v2-notice-two-loads-compare.js";
import { firstLoadProblem, summarizeLoad, summariesConcordant } from "./public-audit-v2-consent-stage-load-checks.js";
import type { ConsentStageInput } from "./public-audit-v2-consent-stage-types.js";

export function nonExemptCookiesBeforeChoiceOf(input: ConsentStageInput): boolean | null {
  if (input.captureLocation !== PUBLIC_AUDIT_V2_CAPTURE_LOCATION) return null;
  const [first, second] = input.loads;
  if (firstLoadProblem(first) !== null || firstLoadProblem(second) !== null) return null;
  const firstSummary = summarizeLoad(first);
  if (!summariesConcordant(firstSummary, summarizeLoad(second))) return null;
  return firstSummary.nonExempt.total > 0;
}
