import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1 } from "@desarrolloseguro/core";
import {
  indexAccessibilityLoadV1,
  resultOfAccessibilityCheckV1,
} from "./public-audit-v2-accessibility-confirmation-loads.js";
import {
  fullLoadFixture,
  partialLoadFixture,
} from "./public-audit-v2-accessibility-confirmation-fixtures.js";
import { AccessibilityConfirmationInputError } from "./public-audit-v2-accessibility-confirmation-error.js";

const CODES = PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1;

function errorCodeOf(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (error instanceof AccessibilityConfirmationInputError) return error.code;
    throw error;
  }
  return "no_error";
}

describe("indexAccessibilityLoadV1", () => {
  it("indexes a complete load by check code", () => {
    const index = indexAccessibilityLoadV1("desktop", 2, fullLoadFixture("desktop", 2), CODES);
    expect(index.size).toBe(6);
    expect(resultOfAccessibilityCheckV1(index, "page_title_missing").state).toBe("evaluated_pass");
  });

  it("rejects a result from another profile", () => {
    const results = fullLoadFixture("mobile", 1);
    expect(errorCodeOf(() => indexAccessibilityLoadV1("desktop", 1, results, CODES))).toBe("profile_mismatch");
  });

  it("rejects a result from another load number", () => {
    const results = fullLoadFixture("mobile", 1);
    expect(errorCodeOf(() => indexAccessibilityLoadV1("mobile", 2, results, CODES))).toBe("load_number_mismatch");
  });

  it("rejects a repeated check", () => {
    const results = [...fullLoadFixture("mobile", 1), ...partialLoadFixture("mobile", 1, { language_not_declared: "evaluated_pass" })];
    expect(errorCodeOf(() => indexAccessibilityLoadV1("mobile", 1, results, CODES))).toBe("duplicate_check");
  });

  it("rejects a missing expected check", () => {
    const results = fullLoadFixture("mobile", 1).slice(1);
    expect(errorCodeOf(() => indexAccessibilityLoadV1("mobile", 1, results, CODES))).toBe("missing_check");
  });

  it("rejects a check that was not expected for this load", () => {
    const results = partialLoadFixture("mobile", 3, { page_title_missing: "evaluated_pass" });
    expect(errorCodeOf(() => indexAccessibilityLoadV1("mobile", 3, results, ["language_not_declared"]))).toBe("unexpected_check");
  });

  it("accepts a partial third load that covers exactly the expected checks", () => {
    const results = partialLoadFixture("mobile", 3, { page_title_missing: "evaluated_issue" });
    const index = indexAccessibilityLoadV1("mobile", 3, results, ["page_title_missing"]);
    expect(index.size).toBe(1);
  });
});
