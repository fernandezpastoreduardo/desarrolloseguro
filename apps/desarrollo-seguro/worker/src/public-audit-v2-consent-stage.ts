/**
 * Agregador puro de la etapa de consentimiento «no aplica» (NA1 de
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-not-applicable.md`, secciones 3 a 5).
 *
 * Decide el estado de la etapa a partir de las dos cargas ya reducidas. Orden de evaluación (la primera condición que
 * falla decide), según los dictámenes #11 y #12 y la spec:
 *   1. D7 ubicación declarada; D1, D9, D3 y D4 en cada carga (observación no concluyente).
 *   2. E (D2): las cargas no concuerdan en D5 ni en D10.
 *   3. A: hay algún control de consentimiento en alguna carga (D8): aceptar, rechazar, configurar o guardar preferencias,
 *      y los `ambiguous` solo si la carga los corrobora (dictamen #13, 2.a).
 *   4. D: cookie no exenta reconocida por el catálogo (D5). Gana sobre las desconocidas y sobre los ambiguos.
 *   5. Controles `ambiguous` sin corroboración (único candidato): `indeterminate`, nunca «no aplica».
 *   6. Cookies desconocidas (D10, de cualquier parte): indicio de seguimiento declarado, luego no declarada, luego
 *      declarada técnica. Todas dan `indeterminate` y impiden «no aplica».
 *   7. J: política localizada pero no leída.
 *   8. Claves reconocidas con exención no determinada en alguna carga (reCAPTCHA, CLAVES): `indeterminate`.
 *   9. «No aplica» si D1 a D11 se cumplen. Una política no localizada no lo impide (dictamen #11 y #12, 4.b).
 *
 * `informational` y `dismiss` nunca cuentan como control.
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
import type {
  ConsentStageDecision,
  ConsentStageInput,
  ConsentStageLoadInput,
} from "./public-audit-v2-consent-stage-types.js";
import { PUBLISHED_UNRESPONSIVE_THIRD_PARTIES_MAX_V2 as UNRESPONSIVE_HOSTS_MAX } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { COUNTED_CONSENT_CONTROL_KINDS } from "./public-audit-v2-consent-stage-types.js";

export function decideConsentStage(input: ConsentStageInput): ConsentStageDecision {
  if (input.captureLocation !== PUBLIC_AUDIT_V2_CAPTURE_LOCATION) return indeterminate("location_not_declared");

  const [first, second] = input.loads;
  const problem = firstLoadProblem(first) ?? firstLoadProblem(second);
  if (problem !== null) return problem.motive === "third_party_unresponsive" ? withBothLoadsHosts(problem, input.loads) : problem;

  const firstSummary = summarizeLoad(first);
  if (!summariesConcordant(firstSummary, summarizeLoad(second))) return indeterminate("loads_discordant");

  // Tras la concordancia, las dos cargas tienen los mismos recuentos de D5 y D10: se usan los de la primera.
  if (hasConsentControl(first) || hasConsentControl(second)) return applicable("consent_control_located");
  if (firstSummary.nonExempt.total > 0) {
    // Caso H con cookies no exentas: hallazgo candidato (dictamen #11, 11.1), no flujo ordinario.
    return applicable(input.cookiePolicy === "not_located" ? "cookie_policy_not_located" : "unexempt_cookies_normal_flow");
  }
  if (hasUncorroboratedAmbiguous(first) || hasUncorroboratedAmbiguous(second)) {
    return indeterminate("ambiguous_consent_control");
  }
  // Dictamen #14, 14.1: un control sin contexto no cuenta, y sin ningún control con contexto la comprobación no concluye.
  if (first.contextlessConsentControls > 0 || second.contextlessConsentControls > 0) {
    return indeterminate("consent_control_without_context");
  }
  const unrecognized = firstSummary.unrecognized;
  if (unrecognized.declared_tracking > 0) return indeterminate("unrecognized_declared_tracking");
  if (unrecognized.undeclared > 0) return indeterminate("unrecognized_undeclared");
  if (unrecognized.declared_technical > 0) return indeterminate("unrecognized_declared_technical");
  if (input.cookiePolicy === "located_unread") return indeterminate("cookie_policy_located_unread");
  if (first.exemptionUndetermined === true || second.exemptionUndetermined === true) {
    return indeterminate("recognized_exemption_undetermined");
  }
  return Object.freeze({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads", detail: null });
}

/** D8: aceptar, rechazar, configurar o guardar preferencias, y los `ambiguous` que la carga corrobora. */
function hasConsentControl(load: ConsentStageLoadInput): boolean {
  if (load.consentControls.some(isCountedControl)) return true;
  return load.ambiguousCorroborated && load.consentControls.includes("ambiguous");
}

function hasUncorroboratedAmbiguous(load: ConsentStageLoadInput): boolean {
  return !load.ambiguousCorroborated && load.consentControls.includes("ambiguous");
}

function isCountedControl(kind: ConsentStageLoadInput["consentControls"][number]): boolean {
  return (COUNTED_CONSENT_CONTROL_KINDS as ReadonlyArray<string>).includes(kind);
}

function applicable(motive: ConsentStageDecision["motive"]): ConsentStageDecision {
  return Object.freeze({ status: "applicable", motive, detail: null });
}

/** Los hosts que no respondieron en cualquiera de las dos cargas, únicos y hasta el máximo publicado. */
function withBothLoadsHosts(
  problem: ConsentStageDecision, loads: ConsentStageInput["loads"],
): ConsentStageDecision {
  const hosts = [...new Set(loads.flatMap((load) => load.pageLoad === "complete" ? [] : load.hungThirdPartyHosts ?? []))]
    .slice(0, UNRESPONSIVE_HOSTS_MAX);
  return Object.freeze({ ...problem, unresponsiveThirdParties: hosts });
}
