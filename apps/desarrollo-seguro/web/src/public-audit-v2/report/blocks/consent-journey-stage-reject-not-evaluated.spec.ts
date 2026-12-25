import { describe, expect, it } from "vitest";
import { buildConsentStageModel } from "./consent-journey-stage-presenter.js";
import { CONSENT_STAGE_INDETERMINATE_COMMON } from "../../copy/consent-stage-copy.js";

// Tarjeta del motivo «reject_observation_not_evaluated» (CAP4). Etiqueta «No concluyente» y texto común aprobado del
// dictamen 16 (la etiqueta «No evaluado» pedida en el encargo choca con la etiqueta pública única del dictamen 16: pendiente).
describe("tarjeta de consentimiento con rechazo no observado (CAP4)", () => {
  it("usa la etiqueta «No concluyente» y el texto común aprobado", () => {
    const report = {
      policyVersion: "public-audit-published-report-v2",
      consentStage: { status: "indeterminate", motive: "reject_observation_not_evaluated" },
    } as never;

    expect(buildConsentStageModel(report)).toEqual({
      status: "indeterminate",
      label: "No concluyente",
      paragraphs: [CONSENT_STAGE_INDETERMINATE_COMMON],
      motive: "reject_observation_not_evaluated",
    });
  });
});
