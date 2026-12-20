import { describe, expect, it } from "vitest";
import { resolveReportState } from "./resolve-report-state.js";

describe("resolveReportState", () => {
  it.each([
    ["measured", "measured"],
    ["observed", "measured"],
    ["not_measured", "not-measured"],
    ["budget_exhausted", "not-measured"],
    ["not_implemented", "not-measured"],
    ["incomplete", "incomplete"],
    ["partial", "incomplete"],
    ["not_evaluable", "not-evaluable"],
    ["unknown", "not-evaluable"],
    ["failed", "stage-failed"],
  ])("traduce %s a %s", (internal, expected) => {
    expect(resolveReportState(internal)).toBe(expected);
  });

  it("devuelve null para un estado fuera del vocabulario, sin valor por defecto", () => {
    expect(resolveReportState("something_new")).toBeNull();
  });
});
