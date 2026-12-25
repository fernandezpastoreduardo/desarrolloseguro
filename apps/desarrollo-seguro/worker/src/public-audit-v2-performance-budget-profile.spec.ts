import { describe, expect, it } from "vitest";
import { createPerformanceBudgetLimits } from "./public-audit-v2-performance-budget-limits.js";
import { PublicAuditV2PerformanceStageBudget } from "./public-audit-v2-performance-budget-stage.js";
import { PublicAuditV2PerformanceBudgetInputError } from "./public-audit-v2-performance-budget-types.js";

/*
 * Presupuesto de un perfil con el agregado real de la etapa (el perfil no se construye aislado: sus cupos de etapa
 * vienen de `PublicAuditV2PerformanceStageBudget`). Sin reloj: el tiempo se pasa como argumento.
 */

const MiB = 1024 * 1024;

function openMobile(overrides = {}, startedAtMs = 1_000) {
  const stage = new PublicAuditV2PerformanceStageBudget(createPerformanceBudgetLimits(overrides));
  return stage.openProfile("mobile", startedAtMs);
}

function codeOf(action: () => unknown): string | undefined {
  try {
    action();
  } catch (error) {
    return error instanceof PublicAuditV2PerformanceBudgetInputError ? error.code : undefined;
  }
  return undefined;
}

describe("cupo de peticiones del perfil", () => {
  it("admite exactamente 500 peticiones y excede con la 501", () => {
    const budget = openMobile();
    for (let i = 0; i < 500; i += 1) expect(budget.recordRequest()).toBe(true);
    expect(budget.exceeded).toBe(false);
    expect(budget.usage().requests).toBe(500);

    expect(budget.recordRequest()).toBe(false);
    expect(budget.exceededDimension).toBe("requests");
    expect(budget.usage().requests).toBe(500);
  });

  it("rechaza todo registro posterior al exceso, de cualquier tipo", () => {
    const budget = openMobile({ profileMaxRequests: 1 });
    budget.recordRequest();
    budget.recordRequest();
    expect(budget.recordReceivedBytes(1)).toBe(false);
    expect(budget.observeTime(1_001)).toBe(false);
    expect(budget.usage().receivedBytes).toBe(0);
  });
});

describe("cupo de bytes del perfil", () => {
  it("admite exactamente 24 MiB y excede con un byte más", () => {
    const budget = openMobile();
    expect(budget.recordReceivedBytes(24 * MiB)).toBe(true);
    expect(budget.usage().receivedBytes).toBe(24 * MiB);
    expect(budget.exceeded).toBe(false);

    expect(budget.recordReceivedBytes(1)).toBe(false);
    expect(budget.exceededDimension).toBe("receivedBytes");
    expect(budget.usage().receivedBytes).toBe(24 * MiB);
  });

  it("suma bytes de varias peticiones hasta el tope", () => {
    const budget = openMobile({ profileMaxReceivedBytes: 10 });
    expect(budget.recordReceivedBytes(4)).toBe(true);
    expect(budget.recordReceivedBytes(6)).toBe(true);
    expect(budget.recordReceivedBytes(1)).toBe(false);
  });

  it("una petición de cero bytes no excede", () => {
    const budget = openMobile({ profileMaxReceivedBytes: 1 });
    expect(budget.recordReceivedBytes(0)).toBe(true);
    expect(budget.exceeded).toBe(false);
  });
});

describe("tiempo límite por perfil", () => {
  it("el escritorio conserva 65 s y el móvil usa los suyos", () => {
    const stage = new PublicAuditV2PerformanceStageBudget(createPerformanceBudgetLimits());
    const mobile = stage.openProfile("mobile", 0);
    const desktop = stage.openProfile("desktop", 0);
    expect(mobile.remainingTimeMs(0)).toBe(100_000);
    expect(desktop.remainingTimeMs(0)).toBe(65_000);
  });
});

describe("tiempo límite del perfil (100 s desde su inicio)", () => {
  it("admite exactamente 100 s transcurridos y excede a partir de 100.001 ms", () => {
    const budget = openMobile({}, 5_000);
    expect(budget.observeTime(105_000)).toBe(true);
    expect(budget.usage().elapsedMs).toBe(100_000);
    expect(budget.exceeded).toBe(false);

    expect(budget.observeTime(105_001)).toBe(false);
    expect(budget.exceededDimension).toBe("time");
  });

  it("calcula el tiempo restante sin cambiar el estado y nunca lo devuelve negativo", () => {
    const budget = openMobile({}, 0);
    expect(budget.remainingTimeMs(15_000)).toBe(85_000);
    expect(budget.usage().elapsedMs).toBe(0);
    expect(budget.remainingTimeMs(105_000)).toBe(0);
  });

  it("un perfil excedido por tiempo no admite peticiones", () => {
    const budget = openMobile({}, 0);
    budget.observeTime(100_001);
    expect(budget.recordRequest()).toBe(false);
    expect(budget.remainingTimeMs(100_001)).toBe(0);
  });
});

describe("entradas no válidas (fail-closed)", () => {
  it.each([
    ["decimal", 1.5],
    ["negativo", -1],
    ["NaN", Number.NaN],
  ])("lanza error ante bytes %s sin cambiar el estado", (_label, bytes) => {
    const budget = openMobile();
    budget.recordRequest();
    expect(() => budget.recordReceivedBytes(bytes)).toThrow(PublicAuditV2PerformanceBudgetInputError);
    expect(budget.usage().receivedBytes).toBe(0);
    expect(budget.exceeded).toBe(false);
  });

  it("lanza error ante un instante no finito", () => {
    const budget = openMobile();
    expect(() => budget.observeTime(Number.POSITIVE_INFINITY)).toThrow(PublicAuditV2PerformanceBudgetInputError);
    expect(() => budget.observeTime(Number.NaN)).toThrow(PublicAuditV2PerformanceBudgetInputError);
  });

  it("lanza error con un instante anterior al inicio", () => {
    const budget = openMobile({}, 1_000);
    expect(() => budget.observeTime(999)).toThrow(PublicAuditV2PerformanceBudgetInputError);
    expect(codeOf(() => budget.observeTime(999))).toBe("time_went_backwards");
  });

  it("lanza error si el tiempo retrocede respecto al último instante observado", () => {
    const budget = openMobile({}, 0);
    budget.observeTime(20_000);
    expect(() => budget.observeTime(19_999)).toThrow(PublicAuditV2PerformanceBudgetInputError);
    expect(budget.usage().elapsedMs).toBe(20_000);
  });

  it("rechaza un inicio no válido", () => {
    const stage = new PublicAuditV2PerformanceStageBudget(createPerformanceBudgetLimits());
    expect(() => stage.openProfile("desktop", Number.NaN)).toThrow(PublicAuditV2PerformanceBudgetInputError);
    expect(() => stage.openProfile("desktop", -1)).toThrow(PublicAuditV2PerformanceBudgetInputError);
  });
});

describe("cupo de la etapa visto desde el perfil", () => {
  it("un perfil que agota el agregado de la etapa se excede con stage_requests", () => {
    const stage = new PublicAuditV2PerformanceStageBudget(
      createPerformanceBudgetLimits({ stageMaxRequests: 3, profileMaxRequests: 10 }),
    );
    const mobile = stage.openProfile("mobile", 0);
    const desktop = stage.openProfile("desktop", 0);
    expect(mobile.recordRequest()).toBe(true);
    expect(mobile.recordRequest()).toBe(true);
    expect(desktop.recordRequest()).toBe(true);

    expect(mobile.recordRequest()).toBe(false);
    expect(mobile.exceededDimension).toBe("stage_requests");
    expect(mobile.usage().requests).toBe(2);
  });

  it("un perfil que agota el agregado de bytes se excede con stage_bytes", () => {
    const stage = new PublicAuditV2PerformanceStageBudget(
      createPerformanceBudgetLimits({ stageMaxReceivedBytes: 10, profileMaxReceivedBytes: 100 }),
    );
    const mobile = stage.openProfile("mobile", 0);
    expect(mobile.recordReceivedBytes(10)).toBe(true);
    expect(mobile.recordReceivedBytes(1)).toBe(false);
    expect(mobile.exceededDimension).toBe("stage_bytes");
  });

  it("si el cupo del perfil y el de la etapa se agotan a la vez, se informa primero el del perfil", () => {
    const stage = new PublicAuditV2PerformanceStageBudget(
      createPerformanceBudgetLimits({ stageMaxRequests: 1, profileMaxRequests: 1 }),
    );
    const mobile = stage.openProfile("mobile", 0);
    mobile.recordRequest();
    mobile.recordRequest();
    expect(mobile.exceededDimension).toBe("requests");
  });
});
