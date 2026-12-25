import { describe, expect, it } from "vitest";
import { PublicAuditV2PerformanceBudgetInputError } from "./public-audit-v2-performance-budget-types.js";
import { diagnosticFromThrownError } from "./public-audit-v2-performance-stage-diagnostics.js";

describe("diagnosticFromThrownError", () => {
  it("conserva solo el código cerrado de un error de entrada del presupuesto", () => {
    const diagnostic = diagnosticFromThrownError(
      "mobile",
      new PublicAuditV2PerformanceBudgetInputError("invalid_time", "mensaje con https://sitio.example"),
    );

    expect(diagnostic).toEqual({
      profile: "mobile",
      status: "not_measured_failed",
      code: "budget_input_invalid",
      budgetDimension: null,
      failureCode: null,
      errorClass: null,
      captureIssue: null,
      missingMetrics: [],
      budgetInputErrorCode: "invalid_time",
      usage: null,
    });
    expect(JSON.stringify(diagnostic)).not.toContain("sitio.example");
  });

  it("reduce cualquier otro error a collector_threw sin su mensaje", () => {
    const diagnostic = diagnosticFromThrownError("desktop", new TypeError("https://sitio.example/secreto"));

    expect(diagnostic.code).toBe("collector_threw");
    expect(diagnostic.profile).toBe("desktop");
    expect(diagnostic.budgetInputErrorCode).toBeNull();
    expect(diagnostic.errorClass).toBe("other");
    expect(JSON.stringify(diagnostic)).not.toContain("secreto");
  });

  it("conserva la clase de un tiempo agotado que escapa del colector", () => {
    const error = new Error("https://sitio.example/secreto");
    error.name = "TimeoutError";

    expect(diagnosticFromThrownError("mobile", error).errorClass).toBe("timeout");
  });
});
