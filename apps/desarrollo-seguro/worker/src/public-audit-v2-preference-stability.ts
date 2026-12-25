/**
 * «Sin cambios entre cargas» (dictamen 23, criterio de la central): una preferencia solo consta si las dos cargas la
 * valoraron con la misma categoría. Si cambia, o una de las dos no pudo valorarla, falta. Función pura.
 */
import type { PreferenceKeyFinding } from "./public-audit-v2-preference-key-contract.js";
import { preferenceFamilyOf } from "./public-audit-v2-preference-keys.js";
import type { ConsentStageLoadObservation } from "./public-audit-v2-consent-stage-observation-types.js";

export function withStablePreferences(
  loads: readonly [ConsentStageLoadObservation, ConsentStageLoadObservation],
): [ConsentStageLoadObservation, ConsentStageLoadObservation] {
  const [first, second] = loads;
  return [comparedWith(first, second), comparedWith(second, first)];
}

function comparedWith(load: ConsentStageLoadObservation, other: ConsentStageLoadObservation): ConsentStageLoadObservation {
  const capture = load.browser.consentStageCapture;
  if (capture === undefined || !("snapshot" in capture) || capture.preferenceKeys === undefined) return load;
  const others = findingsOf(other);
  const preferenceKeys = capture.preferenceKeys.map((finding) => {
    if (preferenceFamilyOf(finding.name) === "balancer") return finding;
    const same = others.some((candidate) => candidate.source === finding.source && candidate.name === finding.name &&
      candidate.domain === finding.domain && candidate.category === finding.category);
    return same ? finding : { ...finding, missing: [...finding.missing, "not_stable_between_loads" as const] };
  });
  return { ...load, browser: { ...load.browser, consentStageCapture: { ...capture, preferenceKeys } } };
}

function findingsOf(load: ConsentStageLoadObservation): readonly PreferenceKeyFinding[] {
  const capture = load.browser.consentStageCapture;
  return capture !== undefined && "snapshot" in capture ? capture.preferenceKeys ?? [] : [];
}
