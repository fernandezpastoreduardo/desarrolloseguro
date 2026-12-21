import { describe, expect, it } from "vitest";
import { checkPublicAuditV2AccessibilityPageTitle } from "./public-audit-v2-accessibility-check-page-title.js";
import { OBSERVED } from "./public-audit-v2-accessibility-check-fixtures.js";

describe("checkPublicAuditV2AccessibilityPageTitle (2.4.2)", () => {
  it("passes with a non-empty title", () => {
    expect(checkPublicAuditV2AccessibilityPageTitle({ observation: OBSERVED, title: "Inicio" }).state)
      .toBe("evaluated_pass");
  });

  it("reports an issue when the title element is absent", () => {
    const outcome = checkPublicAuditV2AccessibilityPageTitle({ observation: OBSERVED, title: null });
    expect(outcome.state).toBe("evaluated_issue");
    expect(outcome.counts).toBeNull();
    expect(outcome.candidates).toEqual([{ element: { tag: "head", position: 0, attributeNames: [] }, fragment: "<head>" }]);
  });

  it("reports an issue when the title is empty", () => {
    expect(checkPublicAuditV2AccessibilityPageTitle({ observation: OBSERVED, title: "" }).state).toBe("evaluated_issue");
  });

  it("treats a title made only of spaces as empty", () => {
    expect(checkPublicAuditV2AccessibilityPageTitle({ observation: OBSERVED, title: " \t\n " }).state)
      .toBe("evaluated_issue");
  });

  it("is not evaluable behind an access wall, even when a title is present", () => {
    const outcome = checkPublicAuditV2AccessibilityPageTitle({
      observation: { status: "blocked", reasonCode: "access_wall" },
      title: "Inicio",
    });
    expect(outcome.state).toBe("not_evaluable");
    expect(outcome.reasonCode).toBe("access_wall");
  });

  it("maps a protection block to not_evaluable", () => {
    expect(checkPublicAuditV2AccessibilityPageTitle({
      observation: { status: "blocked", reasonCode: "protection_block" },
      title: null,
    }).state).toBe("not_evaluable");
  });

  it("maps an internal error to error", () => {
    expect(checkPublicAuditV2AccessibilityPageTitle({
      observation: { status: "blocked", reasonCode: "internal_error" },
      title: null,
    }).state).toBe("error");
  });
});
