import { describe, expect, it } from "vitest";
import {
  PUBLISHED_CONSENT_STAGE_MOTIVES_V2,
  parseOptionalPublishedConsentStageV2,
} from "./public-audit-published-consent-stage-v2.js";

// Motivo aditivo de «No concluyente» tras el rechazo (spec «No concluyente: nota V3 provisional», CAP4).
describe("motivo de consentimiento «reject_observation_not_evaluated» (CAP4)", () => {
  it("está en la lista cerrada publicada, como último motivo", () => {
    expect(PUBLISHED_CONSENT_STAGE_MOTIVES_V2).toContain("reject_observation_not_evaluated");
  });

  it("el parser acepta {indeterminate, reject_observation_not_evaluated}", () => {
    expect(parseOptionalPublishedConsentStageV2({
      consentStage: { status: "indeterminate", motive: "reject_observation_not_evaluated" },
    })).toEqual({ consentStage: { status: "indeterminate", motive: "reject_observation_not_evaluated" } });
  });

  it("informes anteriores sin consentStage siguen sin clave", () => {
    expect(parseOptionalPublishedConsentStageV2({})).toEqual({});
  });
});
