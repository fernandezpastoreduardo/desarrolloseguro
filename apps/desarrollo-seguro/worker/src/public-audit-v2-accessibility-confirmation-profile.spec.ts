import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1,
  type PublicAuditAccessibilityCheckCodeV1,
  type PublicAuditAccessibilityProfileV1,
} from "@desarrolloseguro/core";
import { combineAccessibilityProfileConfirmationV1 } from "./public-audit-v2-accessibility-confirmation-profile.js";
import { AccessibilityConfirmationInputError } from "./public-audit-v2-accessibility-confirmation-error.js";
import {
  CONFIRMATION_OBSERVED_AT,
  candidate,
  fullLoadFixture,
  partialLoadFixture,
  singleCheckInputFixture,
  type ConfirmationFixtureOverrides,
} from "./public-audit-v2-accessibility-confirmation-fixtures.js";

const PROFILE: PublicAuditAccessibilityProfileV1 = "mobile";

function resultOf(row: ReturnType<typeof combineAccessibilityProfileConfirmationV1>["row"], code: PublicAuditAccessibilityCheckCodeV1) {
  const found = row.checks.find((check) => check.code === code);
  if (found === undefined) throw new Error("check_missing_in_test");
  return found;
}

function errorCodeOf(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (error instanceof AccessibilityConfirmationInputError) return error.code;
    throw error;
  }
  return "no_error";
}

describe("combineAccessibilityProfileConfirmationV1: clean profile", () => {
  it("publishes a measured row with six checks and the no-issues flag when every load passes", () => {
    const output = combineAccessibilityProfileConfirmationV1({
      profile: PROFILE,
      observedAt: CONFIRMATION_OBSERVED_AT,
      loads: { first: fullLoadFixture(PROFILE, 1), second: fullLoadFixture(PROFILE, 2), third: null },
    });
    expect(output.row.status).toBe("measured");
    expect(output.row.noIssuesPublished).toBe(true);
    expect(output.row.checks.map((check) => check.code)).toEqual(PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1);
    expect(output.row.checks.every((check) => check.state === "no_issue_published")).toBe(true);
    expect(output.row.checks.every((check) => check.counts === null)).toBe(true);
    expect(resultOf(output.row, "image_text_alternative_missing").variant).toBe("text_alternative");
    expect(output.checks.every((check) => check.confirmation === "no_issue")).toBe(true);
  });

  it("treats a check with no elements as no issue in every profile", () => {
    const output = combineAccessibilityProfileConfirmationV1({
      profile: "desktop",
      observedAt: CONFIRMATION_OBSERVED_AT,
      loads: { first: fullLoadFixture("desktop", 1), second: fullLoadFixture("desktop", 2), third: null },
    });
    expect(output.row.noIssuesPublished).toBe(true);
  });
});

describe("combineAccessibilityProfileConfirmationV1: confirmation and publication", () => {
  it("confirms an issue present in both loads and publishes its count and no-issue flag is false", () => {
    const output = combineAccessibilityProfileConfirmationV1(singleCheckInputFixture(
      PROFILE,
      "page_title_missing",
      "evaluated_issue",
      "evaluated_issue",
    ));
    const check = resultOf(output.row, "page_title_missing");
    expect(check.state).toBe("confirmed_issue");
    expect(check.counts).toBeNull();
    expect(output.row.noIssuesPublished).toBe(false);
    expect(output.checks.find((item) => item.code === "page_title_missing")?.confirmation).toBe("confirmed_issue");
  });

  it("does not publish an unconfirmed candidate, and blocks the global no-issues flag", () => {
    const output = combineAccessibilityProfileConfirmationV1(singleCheckInputFixture(
      PROFILE,
      "language_not_declared",
      "evaluated_issue",
      "evaluated_pass",
      "evaluated_pass",
    ));
    const check = resultOf(output.row, "language_not_declared");
    expect(check.state).toBe("no_issue_published");
    expect(output.row.noIssuesPublished).toBe(false);
    expect(output.checks.find((item) => item.code === "language_not_declared")?.confirmation).toBe("unconfirmed_issue");
  });

  it("confirms with the third load when two evaluated loads agree despite a not evaluable load", () => {
    const output = combineAccessibilityProfileConfirmationV1(singleCheckInputFixture(
      PROFILE,
      "viewport_zoom_restricted",
      "evaluated_issue",
      "not_evaluable",
      "evaluated_issue",
    ));
    expect(resultOf(output.row, "viewport_zoom_restricted").state).toBe("confirmed_issue");
    expect(output.row.status).toBe("measured");
  });

  it("marks a check not evaluated when the third load does not confirm it", () => {
    const output = combineAccessibilityProfileConfirmationV1(singleCheckInputFixture(
      PROFILE,
      "viewport_zoom_restricted",
      "evaluated_issue",
      "not_evaluable",
      "evaluated_pass",
    ));
    expect(resultOf(output.row, "viewport_zoom_restricted").state).toBe("not_evaluated");
    expect(output.row.noIssuesPublished).toBe(false);
  });

  it("marks a check not evaluated when a load is not evaluable and no issue is found", () => {
    const output = combineAccessibilityProfileConfirmationV1(singleCheckInputFixture(
      PROFILE,
      "page_title_missing",
      "not_evaluable",
      "evaluated_pass",
    ));
    expect(resultOf(output.row, "page_title_missing").state).toBe("not_evaluated");
    expect(output.row.status).toBe("measured");
    expect(output.row.noIssuesPublished).toBe(false);
  });

  it("keeps the no-issues flag false when a check is not evaluable in both loads", () => {
    const output = combineAccessibilityProfileConfirmationV1(singleCheckInputFixture(
      PROFILE,
      "form_field_name_missing",
      "not_evaluable",
      "not_evaluable",
    ));
    expect(resultOf(output.row, "form_field_name_missing").state).toBe("not_evaluated");
    expect(output.row.noIssuesPublished).toBe(false);
  });
});

describe("combineAccessibilityProfileConfirmationV1: counts and variants", () => {
  it("publishes the smallest image count among the confirming loads", () => {
    const output = combineAccessibilityProfileConfirmationV1({
      profile: PROFILE,
      observedAt: CONFIRMATION_OBSERVED_AT,
      loads: {
        first: fullLoadFixture(PROFILE, 1, {
          image_text_alternative_missing: { issue: [candidate("img", ["src"]), candidate("img", ["src"]), candidate("img", ["src"])] },
        }),
        second: fullLoadFixture(PROFILE, 2, {
          image_text_alternative_missing: { issue: [candidate("img", ["src"]), candidate("img", ["src"])] },
        }),
        third: null,
      },
    });
    expect(resultOf(output.row, "image_text_alternative_missing")).toEqual({
      code: "image_text_alternative_missing",
      state: "confirmed_issue",
      variant: "text_alternative",
      counts: { images: 2 },
    });
  });

  it("publishes the alt_attribute_only variant when confirming loads disagree on it", () => {
    const output = combineAccessibilityProfileConfirmationV1({
      profile: PROFILE,
      observedAt: CONFIRMATION_OBSERVED_AT,
      loads: {
        first: fullLoadFixture(PROFILE, 1, { image_text_alternative_missing: { issue: [candidate("img", ["src"])] } }),
        second: fullLoadFixture(PROFILE, 2, { image_text_alternative_missing: { issue: [candidate("img", ["aria-label"])] } }),
        third: null,
      },
    });
    expect(resultOf(output.row, "image_text_alternative_missing").variant).toBe("alt_attribute_only");
  });

  it("publishes link and button counts from one load only", () => {
    const output = combineAccessibilityProfileConfirmationV1({
      profile: PROFILE,
      observedAt: CONFIRMATION_OBSERVED_AT,
      loads: {
        first: fullLoadFixture(PROFILE, 1, { link_or_button_name_missing: { issue: [candidate("a", ["href"]), candidate("button")] } }),
        second: fullLoadFixture(PROFILE, 2, { link_or_button_name_missing: { issue: [candidate("button"), candidate("button")] } }),
        third: null,
      },
    });
    expect(resultOf(output.row, "link_or_button_name_missing")).toEqual({
      code: "link_or_button_name_missing",
      state: "confirmed_issue",
      variant: null,
      counts: { links: 1, buttons: 1 },
    });
  });
});

describe("combineAccessibilityProfileConfirmationV1: measurement failure", () => {
  it("marks the whole profile not measured and every check not evaluated when a load errors", () => {
    const overrides: ConfirmationFixtureOverrides = { page_title_missing: "error" };
    const output = combineAccessibilityProfileConfirmationV1({
      profile: PROFILE,
      observedAt: CONFIRMATION_OBSERVED_AT,
      loads: {
        first: fullLoadFixture(PROFILE, 1, overrides),
        second: fullLoadFixture(PROFILE, 2, { language_not_declared: { issue: [candidate("html")] } }),
        third: partialLoadFixture(PROFILE, 3, { language_not_declared: "evaluated_pass" }),
      },
    });
    expect(output.row.status).toBe("not_measured_failed");
    expect(output.row.noIssuesPublished).toBe(false);
    expect(output.row.checks.every((check) => check.state === "not_evaluated")).toBe(true);
    expect(output.row.checks.every((check) => check.counts === null)).toBe(true);
    expect(output.checks.find((item) => item.code === "language_not_declared")?.confirmation).toBe("unconfirmed_issue");
  });
});

describe("combineAccessibilityProfileConfirmationV1: third load input", () => {
  it("refuses a missing third load when the plan requires it", () => {
    expect(errorCodeOf(() => combineAccessibilityProfileConfirmationV1({
      profile: PROFILE,
      observedAt: CONFIRMATION_OBSERVED_AT,
      loads: {
        first: fullLoadFixture(PROFILE, 1, { page_title_missing: "evaluated_issue" }),
        second: fullLoadFixture(PROFILE, 2),
        third: null,
      },
    }))).toBe("missing_third_load");
  });

  it("refuses a third load when no check requires it", () => {
    expect(errorCodeOf(() => combineAccessibilityProfileConfirmationV1({
      profile: PROFILE,
      observedAt: CONFIRMATION_OBSERVED_AT,
      loads: {
        first: fullLoadFixture(PROFILE, 1),
        second: fullLoadFixture(PROFILE, 2),
        third: partialLoadFixture(PROFILE, 3, { page_title_missing: "evaluated_pass" }),
      },
    }))).toBe("unexpected_third_load");
  });

  it("refuses a third load that covers checks other than the planned ones", () => {
    expect(errorCodeOf(() => combineAccessibilityProfileConfirmationV1({
      profile: PROFILE,
      observedAt: CONFIRMATION_OBSERVED_AT,
      loads: {
        first: fullLoadFixture(PROFILE, 1, { page_title_missing: "evaluated_issue" }),
        second: fullLoadFixture(PROFILE, 2),
        third: partialLoadFixture(PROFILE, 3, { language_not_declared: "evaluated_pass" }),
      },
    }))).toBe("unexpected_check");
  });

  it("refuses a load from another profile", () => {
    expect(errorCodeOf(() => combineAccessibilityProfileConfirmationV1({
      profile: PROFILE,
      observedAt: CONFIRMATION_OBSERVED_AT,
      loads: { first: fullLoadFixture("desktop", 1), second: fullLoadFixture(PROFILE, 2), third: null },
    }))).toBe("profile_mismatch");
  });

  it("refuses an incomplete first load", () => {
    expect(errorCodeOf(() => combineAccessibilityProfileConfirmationV1({
      profile: PROFILE,
      observedAt: CONFIRMATION_OBSERVED_AT,
      loads: { first: fullLoadFixture(PROFILE, 1).slice(0, 5), second: fullLoadFixture(PROFILE, 2), third: null },
    }))).toBe("missing_check");
  });
});

describe("causa notice_covering_page", () => {
  const covered = (loadNumber: 1 | 2) => fullLoadFixture(PROFILE, loadNumber).map((result) =>
    result.evidence.ruleCode === "form_field_name_missing"
      ? { ...result, state: "not_evaluable" as const, reasonCode: "notice_covering_page" as const }
      : result);
  it("se publica solo en la comprobación no evaluada por esa causa", () => {
    const output = combineAccessibilityProfileConfirmationV1({
      profile: PROFILE, observedAt: CONFIRMATION_OBSERVED_AT, loads: { first: covered(1), second: covered(2), third: null },
    });
    expect(resultOf(output.row, "form_field_name_missing")).toMatchObject({ state: "not_evaluated", cause: "notice_covering_page" });
    expect(resultOf(output.row, "page_title_missing")).not.toHaveProperty("cause");
    expect(output.row.status).toBe("measured");
  });
  it("otra causa no evaluable no declara aviso", () => {
    const output = combineAccessibilityProfileConfirmationV1({
      profile: PROFILE, observedAt: CONFIRMATION_OBSERVED_AT,
      loads: { first: fullLoadFixture(PROFILE, 1, { form_field_name_missing: "not_evaluable" }), second: fullLoadFixture(PROFILE, 2), third: null },
    });
    expect(resultOf(output.row, "form_field_name_missing")).not.toHaveProperty("cause");
  });
});
