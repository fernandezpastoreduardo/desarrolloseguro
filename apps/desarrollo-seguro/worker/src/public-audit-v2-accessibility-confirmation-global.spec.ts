import { describe, expect, it } from "vitest";
import type { PublicAuditAccessibilityMeasurementV1 } from "@desarrolloseguro/core";
import { allowsAccessibilityNoIssuesGlobalTextV1 } from "./public-audit-v2-accessibility-confirmation-global.js";
import { combineAccessibilityProfileConfirmationV1 } from "./public-audit-v2-accessibility-confirmation-profile.js";
import { fullLoadFixture, partialLoadFixture, CONFIRMATION_OBSERVED_AT } from "./public-audit-v2-accessibility-confirmation-fixtures.js";

function cleanRow(profile: "mobile" | "desktop"): PublicAuditAccessibilityMeasurementV1 {
  return combineAccessibilityProfileConfirmationV1({
    profile,
    observedAt: CONFIRMATION_OBSERVED_AT,
    loads: { first: fullLoadFixture(profile, 1), second: fullLoadFixture(profile, 2), third: null },
  }).row;
}

function unconfirmedRow(profile: "mobile" | "desktop"): PublicAuditAccessibilityMeasurementV1 {
  return combineAccessibilityProfileConfirmationV1({
    profile,
    observedAt: CONFIRMATION_OBSERVED_AT,
    loads: {
      first: fullLoadFixture(profile, 1, { language_not_declared: "evaluated_issue" }),
      second: fullLoadFixture(profile, 2),
      third: partialLoadFixture(profile, 3, { language_not_declared: "evaluated_pass" }),
    },
  }).row;
}

describe("allowsAccessibilityNoIssuesGlobalTextV1", () => {
  it("allows the global text only when both profiles have no issues published", () => {
    expect(allowsAccessibilityNoIssuesGlobalTextV1([cleanRow("mobile"), cleanRow("desktop")])).toBe(true);
  });

  it("denies the global text when one profile has an unconfirmed candidate", () => {
    expect(allowsAccessibilityNoIssuesGlobalTextV1([cleanRow("mobile"), unconfirmedRow("desktop")])).toBe(false);
    expect(allowsAccessibilityNoIssuesGlobalTextV1([unconfirmedRow("mobile"), cleanRow("desktop")])).toBe(false);
  });

  it("refuses an incomplete or duplicated set of profile rows", () => {
    expect(() => allowsAccessibilityNoIssuesGlobalTextV1([cleanRow("mobile")])).toThrow();
    expect(() => allowsAccessibilityNoIssuesGlobalTextV1([cleanRow("mobile"), cleanRow("mobile")])).toThrow();
  });
});
