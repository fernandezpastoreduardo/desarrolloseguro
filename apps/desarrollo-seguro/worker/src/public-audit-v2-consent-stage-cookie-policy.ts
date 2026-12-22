/**
 * Traductor de la lectura pasiva de la política de cookies a la observación del glue de la etapa de consentimiento
 * (T2b, tarea 3b-4 de `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`, sección 7). Función pura.
 *
 * Correspondencia (Q6, con la decisión B del desarrollador para `declared_technical`):
 * - Lectura apagada → `disabled`.
 * - Sin enlace de política (`not_found`) → `not_located`.
 * - Enlace localizado pero no leído (`inaccessible`, `not_interpretable`, `too_large`, `read_limit_exceeded`) → `located_unread`.
 * - Leída → `read`. Una cookie no reconocida cuyo nombre aparece en la política con una categoría de R1
 *   (analítica, publicidad, seguimiento, mapa de calor o redes sociales) → `declared_tracking`. Cualquier otra → `undeclared`.
 *
 * Limitación (decisión B, revisable): el registro pasivo solo conserva las cinco categorías de R1. Una cookie que la
 * política declara técnica o necesaria no se registra y se clasifica `undeclared`, no `declared_technical`. Ver la
 * entrada correspondiente en `wanna-bes.md`.
 *
 * Solo usa nombres exactos de cookie, que son los que declara la política (sin dominio).
 */
import type { PassiveCookiePolicyResult } from "./public-audit-v2-cookie-policy-passive-record.js";
import type {
  ConsentStageCookiePolicyObservation,
  ConsentStageKeyRef,
} from "./public-audit-v2-consent-stage-observation-types.js";
import type { UnrecognizedKeyDeclaration } from "./public-audit-v2-consent-stage-types.js";

export function consentStageCookiePolicyOf(result: PassiveCookiePolicyResult): ConsentStageCookiePolicyObservation {
  if (result.status === "disabled") return { state: "disabled" };
  if (result.status === "not_read") {
    return { state: result.reason === "not_found" ? "not_located" : "located_unread" };
  }
  const declaredNames = new Set(result.declarations.map(({ name }) => name));
  return {
    state: "read",
    declarationOf: (key: ConsentStageKeyRef): UnrecognizedKeyDeclaration =>
      declaredNames.has(key.name) ? "declared_tracking" : "undeclared",
  };
}
