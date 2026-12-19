import { PublicAuditV2PerformanceBudgetCounter } from "./public-audit-v2-performance-budget-counter.js";
import {
  PublicAuditV2PerformanceProfileBudget,
  type PerformanceStageCounters,
} from "./public-audit-v2-performance-budget-profile.js";
import {
  PublicAuditV2PerformanceBudgetInputError,
  PERFORMANCE_BUDGET_PROFILES,
  type PerformanceBudgetLimits,
  type PerformanceBudgetProfile,
  type PerformanceBudgetUsage,
} from "./public-audit-v2-performance-budget-types.js";

/**
 * Presupuesto de una etapa de rendimiento: abre un presupuesto por perfil y lleva el agregado de todos ellos. Cada
 * perfil se abre una sola vez. Los perfiles no comparten cupo propio; sólo comparten el agregado de la etapa.
 */
export class PublicAuditV2PerformanceStageBudget {
  private readonly counters: PerformanceStageCounters;
  private readonly opened = new Map<PerformanceBudgetProfile, PublicAuditV2PerformanceProfileBudget>();

  constructor(private readonly limits: PerformanceBudgetLimits) {
    this.counters = {
      requests: new PublicAuditV2PerformanceBudgetCounter(limits.stageMaxRequests),
      receivedBytes: new PublicAuditV2PerformanceBudgetCounter(limits.stageMaxReceivedBytes),
    };
  }

  /**
   * Abre el presupuesto de un perfil en `startedAtMs`. Lanza error si el perfil no existe o ya se abrió.
   */
  openProfile(profile: PerformanceBudgetProfile, startedAtMs: number): PublicAuditV2PerformanceProfileBudget {
    if (!(PERFORMANCE_BUDGET_PROFILES as readonly string[]).includes(profile)) {
      throw new PublicAuditV2PerformanceBudgetInputError("invalid_profile", "Perfil de presupuesto desconocido.");
    }
    if (this.opened.has(profile)) {
      throw new PublicAuditV2PerformanceBudgetInputError("profile_already_open", "El perfil ya tiene presupuesto abierto.");
    }
    const budget = new PublicAuditV2PerformanceProfileBudget(profile, startedAtMs, this.limits, this.counters);
    this.opened.set(profile, budget);
    return budget;
  }

  /** Consumo agregado de la etapa (todos los perfiles juntos), admitido y congelado. */
  aggregateUsage(): PerformanceBudgetUsage {
    return Object.freeze({
      requests: this.counters.requests.total,
      receivedBytes: this.counters.receivedBytes.total,
    });
  }
}
