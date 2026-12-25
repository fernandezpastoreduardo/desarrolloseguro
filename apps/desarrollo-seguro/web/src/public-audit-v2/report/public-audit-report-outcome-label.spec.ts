import { describe, expect, it } from "vitest";
import { getOutcomeLabel } from "./public-audit-report-copy.js";

describe("resultado de una observación (dictamen 41, p.3)", () => {
  it("sin incumplimiento usa la negación aprobada", () => {
    expect(getOutcomeLabel("pass")).toBe("No se ha observado un incumplimiento en las comprobaciones realizadas.");
  });
});
