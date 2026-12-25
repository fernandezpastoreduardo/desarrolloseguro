import { describe, expect, it } from "vitest";
import {
  PERFORMANCE_BUDGET_DEFAULT_LIMITS,
  createPerformanceBudgetLimits,
} from "./public-audit-v2-performance-budget-limits.js";
import { PublicAuditV2PerformanceBudgetInputError } from "./public-audit-v2-performance-budget-types.js";

describe("valores por defecto de P6", () => {
  it("fija 500 peticiones, 24 MiB, 65 s en escritorio y 100 s en móvil por perfil, y 1.000 peticiones y 48 MiB para la etapa", () => {
    expect(PERFORMANCE_BUDGET_DEFAULT_LIMITS).toEqual({
      profileMaxRequests: 500,
      profileMaxReceivedBytes: 24 * 1024 * 1024,
      profileMaxElapsedMs: 65_000,
      mobileMaxElapsedMs: 100_000,
      stageMaxRequests: 1_000,
      stageMaxReceivedBytes: 48 * 1024 * 1024,
    });
  });

  it("el tiempo móvil cubre la descarga de 12,8 MB a 1,6 Mbps (62,4 s medidos) más la ventana de 5 s con margen", () => {
    expect(PERFORMANCE_BUDGET_DEFAULT_LIMITS.mobileMaxElapsedMs).toBeGreaterThanOrEqual(62_500 + 5_000 + 10_000);
  });

  it("el tiempo por perfil cubre la carga más lenta medida en laboratorio (58,43 s) más la ventana de 5 s", () => {
    expect(PERFORMANCE_BUDGET_DEFAULT_LIMITS.profileMaxElapsedMs).toBeGreaterThanOrEqual(58_430 + 5_000);
  });

  it("no puede modificarse", () => {
    expect(Object.isFrozen(PERFORMANCE_BUDGET_DEFAULT_LIMITS)).toBe(true);
  });
});

describe("createPerformanceBudgetLimits", () => {
  it("sin argumentos devuelve los valores por defecto", () => {
    expect(createPerformanceBudgetLimits()).toEqual(PERFORMANCE_BUDGET_DEFAULT_LIMITS);
  });

  it("una clave indicada sustituye su valor y deja el resto por defecto", () => {
    const limits = createPerformanceBudgetLimits({ profileMaxRequests: 800 });
    expect(limits.profileMaxRequests).toBe(800);
    expect(limits.profileMaxReceivedBytes).toBe(PERFORMANCE_BUDGET_DEFAULT_LIMITS.profileMaxReceivedBytes);
  });

  it("devuelve un objeto congelado e independiente de los valores por defecto", () => {
    const limits = createPerformanceBudgetLimits();
    expect(Object.isFrozen(limits)).toBe(true);
    expect(limits).not.toBe(PERFORMANCE_BUDGET_DEFAULT_LIMITS);
  });

  it.each([
    ["cero", 0],
    ["negativo", -1],
    ["decimal", 1.5],
    ["no finito", Number.POSITIVE_INFINITY],
    ["NaN", Number.NaN],
    ["no seguro", Number.MAX_SAFE_INTEGER + 2],
    ["cadena", "500"],
    ["undefined explícito", undefined],
  ])("rechaza un límite no válido (%s) en lugar de usar el valor por defecto", (_label, value) => {
    expect(() => createPerformanceBudgetLimits({ profileMaxRequests: value as number })).toThrow(
      PublicAuditV2PerformanceBudgetInputError,
    );
  });

  it("no altera el objeto de sobrescritura que recibe", () => {
    const overrides = { stageMaxRequests: 2_000 };
    createPerformanceBudgetLimits(overrides);
    expect(overrides).toEqual({ stageMaxRequests: 2_000 });
  });
});
