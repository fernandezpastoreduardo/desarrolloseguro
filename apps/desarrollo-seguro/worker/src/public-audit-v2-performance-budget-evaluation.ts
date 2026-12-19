import type { PublicAuditV2PerformanceProfileBudget } from "./public-audit-v2-performance-budget-profile.js";
import type {
  PerformanceBudgetEvaluation,
  PerformanceBudgetStatus,
} from "./public-audit-v2-performance-budget-types.js";

/**
 * Evalúa el presupuesto de un perfil: si se ha excedido, qué cupo se agotó y el consumo admitido. Sin efectos.
 */
export function evaluatePerformanceProfileBudget(budget: PublicAuditV2PerformanceProfileBudget): PerformanceBudgetEvaluation {
  const exceededDimension = budget.exceededDimension;
  return Object.freeze({
    profile: budget.profile,
    exceeded: exceededDimension !== null,
    exceededDimension,
    usage: budget.usage(),
  });
}

/**
 * Estado de presupuesto que corresponde a una evaluación: `not_measured_budget` si el perfil se ha excedido, y
 * `within_budget` en cualquier otro caso. Los fallos de medición no pasan por aquí.
 */
export function performanceBudgetStatusOf(evaluation: PerformanceBudgetEvaluation): PerformanceBudgetStatus {
  return evaluation.exceeded ? "not_measured_budget" : "within_budget";
}
