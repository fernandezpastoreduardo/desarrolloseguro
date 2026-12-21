/**
 * Agregador puro de la etapa de consentimiento «no aplica» (NA1 de
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-not-applicable.md`, secciones 3 a 5).
 *
 * Decide el estado de la etapa a partir de las dos cargas ya reducidas. Orden de evaluación (la primera condición que
 * falla decide):
 *   1. D7 ubicación declarada; D1, D9, D3 y D4 en cada carga (observación no concluyente).
 *   2. E (D2): las cargas no concuerdan en D5 ni en D10.
 *   3. A: hay algún control de consentimiento en alguna carga (D8).
 *   4. D: cookie no exenta reconocida o tercero declarado de seguimiento (D5 y D10).
 *   5. I: tercero no reconocido y no declarado de seguimiento (D10).
 *   6. J: política localizada pero no leída.
 *   7. H: política no localizada (hallazgo, no «no aplica»).
 *   8. «No aplica» si D1 a D11 se cumplen.
 *
 * No lee páginas, no conecta con el informe, la puntuación ni la UI. Su salida no contiene valores ni nombres de cookies.
 */
import { PUBLIC_AUDIT_V2_CAPTURE_LOCATION } from "./public-audit-v2-notice-two-loads-compare.js";
import {
  firstLoadProblem,
  indeterminate,
  summarizeLoad,
  summariesConcordant,
} from "./public-audit-v2-consent-stage-load-checks.js";
import type { ConsentStageDecision, ConsentStageInput } from "./public-audit-v2-consent-stage-types.js";

export function decideConsentStage(input: ConsentStageInput): ConsentStageDecision {
  if (input.captureLocation !== PUBLIC_AUDIT_V2_CAPTURE_LOCATION) return indeterminate("location_not_declared");

  const [first, second] = input.loads;
  const problem = firstLoadProblem(first) ?? firstLoadProblem(second);
  if (problem !== null) return problem;

  const firstSummary = summarizeLoad(first);
  if (!summariesConcordant(firstSummary, summarizeLoad(second))) return indeterminate("loads_discordant");

  // Tras la concordancia, las dos cargas tienen los mismos recuentos de D5 y D10: se usan los de la primera.
  const hasConsentControl = first.consentControls.length > 0 || second.consentControls.length > 0;
  if (hasConsentControl) return applicable("consent_control_located");
  if (firstSummary.nonExempt.total > 0 || firstSummary.declaredTrackingThirdParty > 0) {
    return applicable("unexempt_cookies_normal_flow");
  }
  if (firstSummary.undeclaredThirdParty > 0) return indeterminate("third_party_undeclared");
  if (input.cookiePolicy === "located_unread") return indeterminate("cookie_policy_located_unread");
  if (input.cookiePolicy === "not_located") return applicable("cookie_policy_not_located");
  return Object.freeze({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
}

function applicable(motive: ConsentStageDecision["motive"]): ConsentStageDecision {
  return Object.freeze({ status: "applicable", motive, detail: null });
}
