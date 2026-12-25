import { describe, expect, it } from "vitest";
import { PERFORMANCE_RATING_SOURCES } from "../../copy/performance-rating-copy.js";
import { ratePerformanceMetric } from "./performance-rating.js";

describe("ratePerformanceMetric (umbrales públicos de web.dev y Lighthouse)", () => {
  it.each([
    ["fcpMs", 1800, "good"], ["fcpMs", 1801, "improvable"], ["fcpMs", 3000, "improvable"], ["fcpMs", 3001, "poor"],
    ["lcpMs", 2500, "good"], ["lcpMs", 4000, "improvable"], ["lcpMs", 28636, "poor"],
    ["cls", 0.1, "good"], ["cls", 0.25, "improvable"], ["cls", 0.26, "poor"],
    ["tbtMs", 200, "good"], ["tbtMs", 600, "improvable"], ["tbtMs", 601, "poor"],
    ["ttfbMs", 800, "good"], ["ttfbMs", 1800, "improvable"], ["ttfbMs", 1801, "poor"],
  ] as const)("%s = %s es %s", (key, value, expected) => {
    expect(ratePerformanceMetric(key, value, "mobile")).toBe(expected);
  });

  it("el peso transferido no tiene valoración", () => {
    expect(ratePerformanceMetric("transferBytes", 9_000_000, "mobile")).toBeNull();
  });

  it.each([[150, "good"], [151, "improvable"], [350, "improvable"], [351, "poor"]] as const)(
    "TBT en escritorio usa los umbrales de la página enlazada: %s es %s", (value, expected) => {
      expect(ratePerformanceMetric("tbtMs", value, "desktop")).toBe(expected);
    });

  it("cada cifra valorada enlaza la página pública de sus umbrales", () => {
    expect(PERFORMANCE_RATING_SOURCES.map(({ key }) => key)).toEqual(["fcpMs", "lcpMs", "cls", "tbtMs", "ttfbMs"]);
    for (const { href } of PERFORMANCE_RATING_SOURCES) expect(href).toMatch(/^https:\/\/(web\.dev\/articles|developer\.chrome\.com\/docs)\//u);
  });
});
