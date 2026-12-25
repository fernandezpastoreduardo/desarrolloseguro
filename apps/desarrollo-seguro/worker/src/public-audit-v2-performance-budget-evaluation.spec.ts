import { describe, expect, it } from "vitest";
import { createPerformanceBudgetLimits } from "./public-audit-v2-performance-budget-limits.js";
import { evaluatePerformanceProfileBudget, performanceBudgetStatusOf } from "./public-audit-v2-performance-budget-evaluation.js";
import type { PublicAuditV2PerformanceProfileBudget } from "./public-audit-v2-performance-budget-profile.js";
import { PublicAuditV2PerformanceStageBudget } from "./public-audit-v2-performance-budget-stage.js";

function stageWith(overrides = {}) {
  return new PublicAuditV2PerformanceStageBudget(createPerformanceBudgetLimits(overrides));
}

describe("evaluatePerformanceProfileBudget", () => {
  it("un perfil dentro de sus cupos no está excedido y su consumo es el admitido", () => {
    const budget = stageWith().openProfile("desktop", 0);
    budget.recordRequest();
    budget.recordReceivedBytes(120);
    budget.observeTime(3_000);

    const evaluation = evaluatePerformanceProfileBudget(budget);
    expect(evaluation).toEqual({
      profile: "desktop",
      exceeded: false,
      exceededDimension: null,
      usage: { requests: 1, receivedBytes: 120, elapsedMs: 3_000 },
    });
    expect(performanceBudgetStatusOf(evaluation)).toBe("within_budget");
  });

  it.each<[string, (budget: PublicAuditV2PerformanceProfileBudget) => void]>([
    ["requests", (budget) => {
      for (let i = 0; i < 501; i += 1) budget.recordRequest();
    }],
    ["receivedBytes", (budget) => {
      budget.recordReceivedBytes(24 * 1024 * 1024 + 1);
    }],
    ["time", (budget) => {
      budget.observeTime(100_001);
    }],
  ])("un exceso por %s se informa como not_measured_budget y con su cupo", (dimension, exhaust) => {
    const budget = stageWith().openProfile("mobile", 0);
    exhaust(budget);

    const evaluation = evaluatePerformanceProfileBudget(budget);
    expect(evaluation.exceeded).toBe(true);
    expect(evaluation.exceededDimension).toBe(dimension);
    expect(performanceBudgetStatusOf(evaluation)).toBe("not_measured_budget");
  });

  it("un exceso por el agregado de la etapa se informa con su dimensión de etapa", () => {
    const stage = stageWith({ stageMaxRequests: 1 });
    stage.openProfile("mobile", 0).recordRequest();
    const desktop = stage.openProfile("desktop", 0);
    desktop.recordRequest();

    expect(evaluatePerformanceProfileBudget(desktop).exceededDimension).toBe("stage_requests");
    expect(performanceBudgetStatusOf(evaluatePerformanceProfileBudget(desktop))).toBe("not_measured_budget");
  });

  it("la evaluación y su consumo están congelados", () => {
    const budget = stageWith().openProfile("mobile", 0);
    budget.recordRequest();
    const evaluation = evaluatePerformanceProfileBudget(budget);
    expect(Object.isFrozen(evaluation)).toBe(true);
    expect(Object.isFrozen(evaluation.usage)).toBe(true);
  });

  it("evaluar no cambia el presupuesto", () => {
    const budget = stageWith().openProfile("mobile", 0);
    budget.recordRequest();
    evaluatePerformanceProfileBudget(budget);
    evaluatePerformanceProfileBudget(budget);
    expect(budget.usage().requests).toBe(1);
    expect(budget.exceeded).toBe(false);
  });
});
