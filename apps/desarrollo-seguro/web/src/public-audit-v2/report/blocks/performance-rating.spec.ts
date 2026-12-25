import { describe, expect, it } from "vitest";
import { ratePerformanceMetric } from "./performance-rating.js";

describe("ratePerformanceMetric (umbrales públicos de Core Web Vitals)", () => {
  it.each([
    ["fcpMs", 1800, "good"], ["fcpMs", 1801, "improvable"], ["fcpMs", 3000, "improvable"], ["fcpMs", 3001, "poor"],
    ["lcpMs", 2500, "good"], ["lcpMs", 4000, "improvable"], ["lcpMs", 28636, "poor"],
    ["cls", 0.1, "good"], ["cls", 0.25, "improvable"], ["cls", 0.26, "poor"],
    ["tbtMs", 200, "good"], ["tbtMs", 600, "improvable"], ["tbtMs", 601, "poor"],
    ["ttfbMs", 800, "good"], ["ttfbMs", 1800, "improvable"], ["ttfbMs", 1801, "poor"],
  ] as const)("%s = %s es %s", (key, value, expected) => {
    expect(ratePerformanceMetric(key, value)).toBe(expected);
  });

  it("el peso transferido no tiene valoración", () => {
    expect(ratePerformanceMetric("transferBytes", 9_000_000)).toBeNull();
  });
});
