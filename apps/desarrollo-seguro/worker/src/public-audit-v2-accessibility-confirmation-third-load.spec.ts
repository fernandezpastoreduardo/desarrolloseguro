import { describe, expect, it } from "vitest";
import {
  type PublicAuditAccessibilityLoadStateV1,
  type PublicAuditAccessibilityProfileV1,
} from "@desarrolloseguro/core";
import { planAccessibilityThirdLoadChecksV1 } from "./public-audit-v2-accessibility-confirmation-third-load.js";
import { indexAccessibilityLoadV1 } from "./public-audit-v2-accessibility-confirmation-loads.js";
import { fullLoadFixture } from "./public-audit-v2-accessibility-confirmation-fixtures.js";
import { PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1 } from "@desarrolloseguro/core";

const PROFILE: PublicAuditAccessibilityProfileV1 = "mobile";

function plan(first: PublicAuditAccessibilityLoadStateV1, second: PublicAuditAccessibilityLoadStateV1) {
  const codes = PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1;
  const firstIndex = indexAccessibilityLoadV1(PROFILE, 1, fullLoadFixture(PROFILE, 1, {
    form_field_name_missing: first,
  }), codes);
  const secondIndex = indexAccessibilityLoadV1(PROFILE, 2, fullLoadFixture(PROFILE, 2, {
    form_field_name_missing: second,
  }), codes);
  return planAccessibilityThirdLoadChecksV1(firstIndex, secondIndex);
}

describe("planAccessibilityThirdLoadChecksV1", () => {
  it.each([
    ["evaluated_pass", "evaluated_pass", false],
    ["evaluated_issue", "evaluated_issue", false],
    ["evaluated_issue", "evaluated_pass", true],
    ["evaluated_pass", "evaluated_issue", true],
    ["evaluated_issue", "not_evaluable", true],
    ["not_evaluable", "evaluated_issue", true],
    ["evaluated_issue", "error", true],
    ["error", "evaluated_issue", true],
    ["evaluated_pass", "not_evaluable", false],
    ["not_evaluable", "not_evaluable", false],
    ["error", "evaluated_pass", false],
  ] as const)("first=%s second=%s requires third=%s", (first, second, required) => {
    const checks = plan(first, second);
    expect(checks.includes("form_field_name_missing")).toBe(required);
  });

  it("returns only the checks where exactly one of the two loads detects an issue", () => {
    const codes = PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1;
    const first = indexAccessibilityLoadV1(PROFILE, 1, fullLoadFixture(PROFILE, 1, {
      page_title_missing: "evaluated_issue",
      language_not_declared: "evaluated_issue",
    }), codes);
    const second = indexAccessibilityLoadV1(PROFILE, 2, fullLoadFixture(PROFILE, 2, {
      language_not_declared: "evaluated_issue",
      viewport_zoom_restricted: "evaluated_issue",
    }), codes);
    expect(planAccessibilityThirdLoadChecksV1(first, second)).toEqual([
      "page_title_missing",
      "viewport_zoom_restricted",
    ]);
  });

  it("requires no third load when no check has an issue in either of the first two loads", () => {
    const codes = PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1;
    const first = indexAccessibilityLoadV1(PROFILE, 1, fullLoadFixture(PROFILE, 1), codes);
    const second = indexAccessibilityLoadV1(PROFILE, 2, fullLoadFixture(PROFILE, 2), codes);
    expect(planAccessibilityThirdLoadChecksV1(first, second)).toEqual([]);
  });
});
