import { describe, expect, it } from "vitest";
import { checkPublicAuditV2AccessibilityLanguage } from "./public-audit-v2-accessibility-check-language.js";
import { OBSERVED } from "./public-audit-v2-accessibility-check-fixtures.js";

describe("checkPublicAuditV2AccessibilityLanguage (3.1.1)", () => {
  it("passes when html declares a non-empty lang", () => {
    expect(checkPublicAuditV2AccessibilityLanguage({ observation: OBSERVED, htmlLang: "es" })).toEqual({
      state: "evaluated_pass",
      reasonCode: null,
      candidates: [],
      counts: null,
      variant: null,
    });
  });

  it("accepts a non-empty value even when it is not a valid language code", () => {
    expect(checkPublicAuditV2AccessibilityLanguage({ observation: OBSERVED, htmlLang: "xx-not-a-code" }).state)
      .toBe("evaluated_pass");
  });

  it("reports an issue when the lang attribute is absent, with no attribute names in the candidate", () => {
    const outcome = checkPublicAuditV2AccessibilityLanguage({ observation: OBSERVED, htmlLang: null });
    expect(outcome.state).toBe("evaluated_issue");
    expect(outcome.counts).toBeNull();
    expect(outcome.candidates).toEqual([{ element: { tag: "html", position: 0, attributeNames: [] }, fragment: "<html>" }]);
  });

  it("reports an issue when the lang attribute is empty and names it without its value", () => {
    const outcome = checkPublicAuditV2AccessibilityLanguage({ observation: OBSERVED, htmlLang: "" });
    expect(outcome.state).toBe("evaluated_issue");
    expect(outcome.candidates[0]?.element.attributeNames).toEqual(["lang"]);
  });

  it("treats a whitespace-only lang as empty", () => {
    expect(checkPublicAuditV2AccessibilityLanguage({ observation: OBSERVED, htmlLang: "   " }).state)
      .toBe("evaluated_issue");
  });

  it("is not evaluable behind a wall and never passes", () => {
    const outcome = checkPublicAuditV2AccessibilityLanguage({
      observation: { status: "blocked", reasonCode: "access_wall" },
      htmlLang: "es",
    });
    expect(outcome).toEqual({ state: "not_evaluable", reasonCode: "access_wall", candidates: [], counts: null, variant: null });
  });

  it("maps a time limit to error, not to a favourable result", () => {
    const outcome = checkPublicAuditV2AccessibilityLanguage({
      observation: { status: "blocked", reasonCode: "time_limit" },
      htmlLang: null,
    });
    expect(outcome.state).toBe("error");
    expect(outcome.reasonCode).toBe("time_limit");
  });
});
