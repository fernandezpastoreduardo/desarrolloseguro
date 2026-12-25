import { describe, expect, it } from "vitest";
import { parseOptionalPublishedConsentStageV2 } from "./public-audit-published-consent-stage-v2.js";

const stage = { status: "indeterminate", motive: "unrecognized_undeclared" } as const;

describe("notas de la etapa de consentimiento (CLAVES)", () => {
  it("acepta códigos cerrados sin repetir", () => {
    const notes = ["preference_sent_in_request", "preference_no_visible_match"];
    expect(parseOptionalPublishedConsentStageV2({ consentStage: { ...stage, notes } }).consentStage)
      .toEqual({ ...stage, notes });
  });

  it("acepta el motivo y las notas de reCAPTCHA y de preferencia única", () => {
    const value = {
      status: "indeterminate", motive: "recognized_exemption_undetermined",
      notes: ["web_preference_is_only_key", "recaptcha_exemption_undetermined", "informational_notice_observed",
        "consent_notice_signals_observed"],
    };
    expect(parseOptionalPublishedConsentStageV2({ consentStage: value }).consentStage).toEqual(value);
  });

  it.each([[[]], [["texto libre"]], [["preference_sent_in_request", "preference_sent_in_request"]], ["x"]])(
    "rechaza %j", (notes) => {
      expect(() => parseOptionalPublishedConsentStageV2({ consentStage: { ...stage, notes } })).toThrow();
    });
});
