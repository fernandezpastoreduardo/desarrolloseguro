import { describe, expect, it } from "vitest";
import { checkPublicAuditV2AccessibilityViewportZoom } from "./public-audit-v2-accessibility-check-viewport-zoom.js";
import { elementFixture, OBSERVED } from "./public-audit-v2-accessibility-check-fixtures.js";

function viewportWith(content: string | undefined) {
  return elementFixture("meta", {
    position: 3,
    attributes: content === undefined ? { name: "viewport" } : { name: "viewport", content },
  });
}

function run(viewportMeta: ReturnType<typeof viewportWith> | null) {
  return checkPublicAuditV2AccessibilityViewportZoom({ observation: OBSERVED, viewportMeta });
}

describe("checkPublicAuditV2AccessibilityViewportZoom (1.4.4)", () => {
  it("passes when there is no viewport meta element", () => {
    expect(run(null)).toEqual({ state: "evaluated_pass", reasonCode: null, candidates: [], counts: null, variant: null });
  });

  it("passes when the viewport meta has no content attribute", () => {
    expect(run(viewportWith(undefined)).state).toBe("evaluated_pass");
  });

  it("passes a common responsive viewport", () => {
    expect(run(viewportWith("width=device-width, initial-scale=1")).state).toBe("evaluated_pass");
  });

  it("reports user-scalable=no as a potentially restrictive viewport, with the meta element as candidate", () => {
    const outcome = run(viewportWith("width=device-width, user-scalable=no"));
    expect(outcome.state).toBe("evaluated_issue");
    expect(outcome.counts).toBeNull();
    expect(outcome.candidates).toEqual([
      { element: { tag: "meta", position: 3, attributeNames: ["name", "content"] }, fragment: "<meta>" },
    ]);
  });

  it("reads the user-scalable value without case sensitivity and ignores spaces around the declaration", () => {
    expect(run(viewportWith("user-scalable = NO")).state).toBe("evaluated_issue");
  });

  it("does not treat user-scalable=yes as a restriction", () => {
    expect(run(viewportWith("user-scalable=yes")).state).toBe("evaluated_pass");
  });

  it("reports maximum-scale below 2", () => {
    expect(run(viewportWith("maximum-scale=1")).state).toBe("evaluated_issue");
    expect(run(viewportWith("maximum-scale=1.9")).state).toBe("evaluated_issue");
    expect(run(viewportWith("maximum-scale=1.0")).state).toBe("evaluated_issue");
  });

  it("passes maximum-scale of exactly 2 or more", () => {
    expect(run(viewportWith("maximum-scale=2")).state).toBe("evaluated_pass");
    expect(run(viewportWith("maximum-scale=5")).state).toBe("evaluated_pass");
  });

  it("ignores a maximum-scale value that is not a number", () => {
    expect(run(viewportWith("maximum-scale=abc")).state).toBe("evaluated_pass");
    expect(run(viewportWith("maximum-scale=")).state).toBe("evaluated_pass");
  });

  it("uses the last declaration when a key is repeated", () => {
    expect(run(viewportWith("maximum-scale=1, maximum-scale=5")).state).toBe("evaluated_pass");
    expect(run(viewportWith("maximum-scale=5, maximum-scale=1")).state).toBe("evaluated_issue");
  });

  it("ignores fragments without an equals sign and empty declarations", () => {
    expect(run(viewportWith("width, , initial-scale=1")).state).toBe("evaluated_pass");
  });

  it("is not evaluable behind an access wall, even with a restrictive viewport", () => {
    const outcome = checkPublicAuditV2AccessibilityViewportZoom({
      observation: { status: "blocked", reasonCode: "access_wall" },
      viewportMeta: viewportWith("user-scalable=no"),
    });
    expect(outcome.state).toBe("not_evaluable");
    expect(outcome.candidates).toEqual([]);
  });
});
