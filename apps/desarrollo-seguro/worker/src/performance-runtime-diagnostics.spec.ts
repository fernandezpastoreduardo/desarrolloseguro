import { describe, expect, it } from "vitest";
import { parsePerformanceRuntimeDiagnostics } from "./performance-runtime-diagnostics.js";

describe("parsePerformanceRuntimeDiagnostics", () => {
  it("keeps bounded mobile and desktop failure details from stderr", () => {
    const result = parsePerformanceRuntimeDiagnostics([
      "unrelated browser output",
      JSON.stringify({ type: "performance_desktop_runtime_error", stage: "navigate", errorClass: "target_closed" }),
      JSON.stringify({
        type: "lighthouse_mobile_result_incomplete",
        missingMetrics: ["fcpMs", "score"],
        resultShape: {
          performanceCategoryPresent: true,
          performanceScorePresent: false,
          auditsObjectPresent: true,
          requiredAuditsPresent: ["first-contentful-paint", "metrics"],
          runtimeErrorPresent: false,
        },
      }),
    ].join("\n"));

    expect(result).toEqual([
      { type: "performance_desktop_runtime_error", stage: "navigate", errorClass: "target_closed" },
      {
        type: "lighthouse_mobile_result_incomplete",
        missingMetrics: ["fcpMs", "score"],
        resultShape: {
          performanceCategoryPresent: true,
          performanceScorePresent: false,
          auditsObjectPresent: true,
          requiredAuditsPresent: ["first-contentful-paint", "metrics"],
          runtimeErrorPresent: false,
        },
      },
    ]);
  });

  it("drops malformed events, unrecognized fields and raw exception text", () => {
    const result = parsePerformanceRuntimeDiagnostics([
      JSON.stringify({ type: "performance_desktop_runtime_error", stage: "navigate", errorClass: "target_closed", message: "private" }),
      JSON.stringify({ type: "lighthouse_mobile_result_incomplete", missingMetrics: ["fcpMs"], resultShape: {}, url: "https://private.example/?token=x" }),
      JSON.stringify({ type: "lighthouse_mobile_runtime_error", stage: "run_lighthouse", errorClass: "other" }),
      "x".repeat(2_049),
    ].join("\n"));

    expect(result).toEqual([{ type: "lighthouse_mobile_runtime_error", stage: "run_lighthouse", errorClass: "other" }]);
    expect(JSON.stringify(result)).not.toContain("private");
    expect(JSON.stringify(result)).not.toContain("token");
  });
});
