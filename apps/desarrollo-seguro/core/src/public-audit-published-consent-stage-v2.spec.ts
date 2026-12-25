import { describe, expect, it } from "vitest";
import {
  PUBLISHED_CONSENT_STAGE_MOTIVES_V2,
  PUBLISHED_CONSENT_STAGE_STATUSES_V2,
  parseOptionalPublishedConsentStageV2,
} from "./public-audit-published-consent-stage-v2.js";

describe("published consent stage V2 field", () => {
  it("returns no key when the field is absent (reports from before the MVP)", () => {
    expect(parseOptionalPublishedConsentStageV2({})).toEqual({});
    expect(parseOptionalPublishedConsentStageV2({})).not.toHaveProperty("consentStage");
  });

  it("accepts every closed status and motive as a plain status/motive pair", () => {
    expect(parseOptionalPublishedConsentStageV2({
      consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" },
    })).toEqual({ consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" } });
    expect(parseOptionalPublishedConsentStageV2({
      consentStage: { status: "indeterminate", motive: "cookie_policy_located_unread" },
    }).consentStage).toEqual({ status: "indeterminate", motive: "cookie_policy_located_unread" });
    for (const status of PUBLISHED_CONSENT_STAGE_STATUSES_V2) {
      for (const motive of PUBLISHED_CONSENT_STAGE_MOTIVES_V2) {
        // `third_party_unresponsive` exige sus hosts y estado `indeterminate` (contrato aparte, spec de notas).
        if (motive === "third_party_unresponsive") continue;
        expect(parseOptionalPublishedConsentStageV2({ consentStage: { status, motive } }).consentStage)
          .toEqual({ status, motive });
      }
    }
  });

  it("rejects statuses and motives outside the closed lists, including disabled and free text", () => {
    const bad = [
      { status: "disabled", motive: "consent_control_located" },
      { status: "applicable", motive: "absence_pending_luna_extra" },
      { status: "Applicable", motive: "consent_control_located" },
      { status: "applicable", motive: "https://example.test/cookies" },
      { status: "applicable", motive: "Texto libre aprobado" },
      { status: "applicable", motive: "" },
      { status: "applicable", motive: undefined },
      { status: null, motive: "consent_control_located" },
    ];
    for (const consentStage of bad) {
      expect(() => parseOptionalPublishedConsentStageV2({ consentStage })).toThrow("invalid_public_audit_published_consent_stage_v2");
    }
  });

  it("rejects extra keys, missing keys and non-record values so that no text field can be smuggled in", () => {
    const bad: unknown[] = [
      { status: "applicable", motive: "consent_control_located", text: "texto" },
      { status: "applicable", motive: "consent_control_located", url: "https://example.test" },
      { status: "applicable" },
      { motive: "consent_control_located" },
      "applicable",
      ["applicable", "consent_control_located"],
      null,
      undefined,
    ];
    for (const consentStage of bad) {
      expect(() => parseOptionalPublishedConsentStageV2({ consentStage })).toThrow();
    }
  });

  it("keeps the motive list closed and in sync with the statuses it may accompany", () => {
    expect(PUBLISHED_CONSENT_STAGE_STATUSES_V2).toEqual(["not_applicable", "applicable", "indeterminate"]);
    expect(PUBLISHED_CONSENT_STAGE_MOTIVES_V2).toHaveLength(20);
    expect(new Set(PUBLISHED_CONSENT_STAGE_MOTIVES_V2).size).toBe(PUBLISHED_CONSENT_STAGE_MOTIVES_V2.length);
  });
});
