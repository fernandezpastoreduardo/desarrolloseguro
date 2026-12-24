import { describe, expect, it } from "vitest";
import { buildConsentStageModel } from "./consent-journey-stage-presenter.js";

// Tarjeta del motivo «reject_observation_not_evaluated» (CAP4, dictamen 37, punto 3): la comprobación de rechazo no llegó
// a ejecutarse, así que la etiqueta es «No evaluada» con su literal propio. No lleva el texto común de «No concluyente».
const NOT_EVALUATED_TEXT =
  "No se realizó esta comprobación y no existe resultado para esta etapa. La nota global, si se muestra, es provisional y no incorpora esta comprobación.";

describe("tarjeta de consentimiento con rechazo no observado (CAP4)", () => {
  it("usa la etiqueta «No evaluada» y solo su literal", () => {
    const report = {
      policyVersion: "public-audit-published-report-v2",
      consentStage: { status: "indeterminate", motive: "reject_observation_not_evaluated" },
    } as never;

    expect(buildConsentStageModel(report)).toEqual({
      status: "indeterminate",
      label: "No evaluada",
      paragraphs: [NOT_EVALUATED_TEXT],
      motive: "reject_observation_not_evaluated",
    });
  });
});
