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

  it("acepta third_party_unresponsive solo con sus hosts (1 a 5, únicos, nombres de host)", () => {
    const value = { status: "indeterminate", motive: "third_party_unresponsive", unresponsiveThirdParties: ["cmp.consent-manager.example.net"] };
    expect(parseOptionalPublishedConsentStageV2({ consentStage: value }).consentStage).toEqual(value);
    const bad = [
      { status: "indeterminate", motive: "third_party_unresponsive" },
      { status: "applicable", motive: "third_party_unresponsive", unresponsiveThirdParties: ["a.example.net"] },
      { ...stage, unresponsiveThirdParties: ["a.example.net"] },
      { ...value, unresponsiveThirdParties: [] },
      { ...value, unresponsiveThirdParties: ["a.example.net", "a.example.net"] },
      { ...value, unresponsiveThirdParties: ["https://a.example.net/x"] },
      { ...value, unresponsiveThirdParties: ["a.example.net:443"] },
      { ...value, unresponsiveThirdParties: ["a.example.net", "b.example.net", "c.example.net", "d.example.net", "e.example.net", "f.example.net"] },
    ];
    for (const consentStage of bad) expect(() => parseOptionalPublishedConsentStageV2({ consentStage })).toThrow();
  });

  it.each([[[]], [["texto libre"]], [["preference_sent_in_request", "preference_sent_in_request"]], ["x"]])(
    "rechaza %j", (notes) => {
      expect(() => parseOptionalPublishedConsentStageV2({ consentStage: { ...stage, notes } })).toThrow();
    });
});
