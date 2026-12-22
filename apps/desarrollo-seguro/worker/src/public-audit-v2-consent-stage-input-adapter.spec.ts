import { describe, expect, it } from "vitest";
import { adaptConsentStageObservation } from "./public-audit-v2-consent-stage-input-adapter.js";
import type { ConsentStageCookiePolicyObservation } from "./public-audit-v2-consent-stage-observation-types.js";
import { COOKIE_POLICY_STATES } from "./public-audit-v2-consent-stage-types.js";
import { cleanObservedLoad, observationWith } from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";

const adaptObservation = (observation: Parameters<typeof adaptConsentStageObservation>[0]) =>
  adaptConsentStageObservation(observation, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);

describe("adaptador de la observación completa de la etapa (T2a)", () => {
  it("declara la ubicación del MVP como supuesto EU, no como medición", () => {
    const input = adaptObservation(observationWith({ state: "not_located" }));
    expect(input.captureLocation).toBe("EU");
  });

  it("produce exactamente dos cargas en el orden de entrada", () => {
    const first = cleanObservedLoad({ storageReadComplete: false });
    const second = cleanObservedLoad({ ambiguousCorroborated: true });
    const input = adaptObservation(observationWith({ state: "not_located" }, [first, second]));
    expect(input.loads).toHaveLength(2);
    expect(input.loads[0].storageReadComplete).toBe(false);
    expect(input.loads[1].ambiguousCorroborated).toBe(true);
  });

  it.each(COOKIE_POLICY_STATES)("traslada el estado de política «%s» sin cambios", (state) => {
    const policy: ConsentStageCookiePolicyObservation =
      state === "read" ? { state, declarationOf: () => "undeclared" } : { state };
    expect(adaptObservation(observationWith(policy)).cookiePolicy).toBe(state);
  });
});
