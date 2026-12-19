import { describe, expect, it } from "vitest";
import { createPerformanceBudgetLimits } from "./public-audit-v2-performance-budget-limits.js";
import { PublicAuditV2PerformanceStageBudget } from "./public-audit-v2-performance-budget-stage.js";
import { PublicAuditV2PerformanceBudgetInputError } from "./public-audit-v2-performance-budget-types.js";

describe("PublicAuditV2PerformanceStageBudget", () => {
  it("abre un presupuesto independiente por perfil", () => {
    const stage = new PublicAuditV2PerformanceStageBudget(createPerformanceBudgetLimits({ profileMaxRequests: 2 }));
    const mobile = stage.openProfile("mobile", 0);
    const desktop = stage.openProfile("desktop", 0);

    mobile.recordRequest();
    mobile.recordRequest();
    expect(mobile.recordRequest()).toBe(false);
    expect(mobile.exceeded).toBe(true);

    expect(desktop.exceeded).toBe(false);
    expect(desktop.recordRequest()).toBe(true);
    expect(desktop.recordRequest()).toBe(true);
    expect(desktop.usage().requests).toBe(2);
  });

  it("agrega el consumo admitido de todos los perfiles", () => {
    const stage = new PublicAuditV2PerformanceStageBudget(createPerformanceBudgetLimits());
    const mobile = stage.openProfile("mobile", 0);
    const desktop = stage.openProfile("desktop", 0);
    mobile.recordRequest();
    mobile.recordReceivedBytes(100);
    desktop.recordRequest();
    desktop.recordRequest();
    desktop.recordReceivedBytes(50);

    expect(stage.aggregateUsage()).toEqual({ requests: 3, receivedBytes: 150 });
  });

  it("el agregado admite el consumo exacto de 1.000 peticiones entre los dos perfiles", () => {
    const stage = new PublicAuditV2PerformanceStageBudget(createPerformanceBudgetLimits());
    const mobile = stage.openProfile("mobile", 0);
    const desktop = stage.openProfile("desktop", 0);
    for (let i = 0; i < 500; i += 1) {
      expect(mobile.recordRequest()).toBe(true);
      expect(desktop.recordRequest()).toBe(true);
    }
    expect(stage.aggregateUsage().requests).toBe(1_000);
    expect(mobile.recordRequest()).toBe(false);
    expect(mobile.exceededDimension).toBe("requests");
  });

  it("no admite el mismo perfil dos veces", () => {
    const stage = new PublicAuditV2PerformanceStageBudget(createPerformanceBudgetLimits());
    stage.openProfile("mobile", 0);
    expect(() => stage.openProfile("mobile", 10)).toThrow(PublicAuditV2PerformanceBudgetInputError);
  });

  it("rechaza un perfil desconocido", () => {
    const stage = new PublicAuditV2PerformanceStageBudget(createPerformanceBudgetLimits());
    expect(() => stage.openProfile("tablet" as "mobile", 0)).toThrow(PublicAuditV2PerformanceBudgetInputError);
  });

  it("el agregado devuelve una copia congelada", () => {
    const stage = new PublicAuditV2PerformanceStageBudget(createPerformanceBudgetLimits());
    const usage = stage.aggregateUsage();
    expect(Object.isFrozen(usage)).toBe(true);
  });
});
