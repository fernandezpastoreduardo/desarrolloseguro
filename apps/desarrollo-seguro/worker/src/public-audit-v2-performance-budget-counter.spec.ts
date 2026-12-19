import { describe, expect, it } from "vitest";
import {
  PublicAuditV2PerformanceBudgetCounter,
  assertNonNegativeSafeInteger,
} from "./public-audit-v2-performance-budget-counter.js";
import { PublicAuditV2PerformanceBudgetInputError } from "./public-audit-v2-performance-budget-types.js";

describe("PublicAuditV2PerformanceBudgetCounter", () => {
  it("admite el consumo exacto en el tope", () => {
    const counter = new PublicAuditV2PerformanceBudgetCounter(3);
    expect(counter.tryAdd(1)).toBe(true);
    expect(counter.tryAdd(2)).toBe(true);
    expect(counter.total).toBe(3);
    expect(counter.fits(0)).toBe(true);
  });

  it("rechaza una unidad por encima del tope sin sumarla", () => {
    const counter = new PublicAuditV2PerformanceBudgetCounter(3);
    counter.tryAdd(3);
    expect(counter.fits(1)).toBe(false);
    expect(counter.tryAdd(1)).toBe(false);
    expect(counter.total).toBe(3);
  });

  it("rechaza una cantidad que supera el resto sin admitir una parte", () => {
    const counter = new PublicAuditV2PerformanceBudgetCounter(10);
    counter.tryAdd(7);
    expect(counter.tryAdd(4)).toBe(false);
    expect(counter.total).toBe(7);
    expect(counter.tryAdd(3)).toBe(true);
    expect(counter.total).toBe(10);
  });

  it("admite cero sin consumir", () => {
    const counter = new PublicAuditV2PerformanceBudgetCounter(1);
    expect(counter.tryAdd(0)).toBe(true);
    expect(counter.total).toBe(0);
  });

  it.each([
    ["cero", 0],
    ["negativo", -5],
    ["no finito", Number.POSITIVE_INFINITY],
  ])("rechaza un tope no válido (%s)", (_label, cap) => {
    expect(() => new PublicAuditV2PerformanceBudgetCounter(cap)).toThrow(PublicAuditV2PerformanceBudgetInputError);
  });

  it.each([
    ["decimal", 1.5],
    ["negativo", -1],
    ["NaN", Number.NaN],
    ["cadena", "1"],
  ])("lanza error ante una cantidad no válida (%s) y no cambia el total", (_label, amount) => {
    const counter = new PublicAuditV2PerformanceBudgetCounter(10);
    counter.tryAdd(4);
    expect(() => counter.tryAdd(amount as number)).toThrow(PublicAuditV2PerformanceBudgetInputError);
    expect(counter.total).toBe(4);
  });
});

describe("assertNonNegativeSafeInteger", () => {
  it("acepta enteros seguros no negativos", () => {
    expect(() => assertNonNegativeSafeInteger(0)).not.toThrow();
    expect(() => assertNonNegativeSafeInteger(Number.MAX_SAFE_INTEGER)).not.toThrow();
  });

  it("rechaza valores que no son enteros seguros no negativos", () => {
    expect(() => assertNonNegativeSafeInteger(-0.5)).toThrow(PublicAuditV2PerformanceBudgetInputError);
    expect(() => assertNonNegativeSafeInteger(undefined)).toThrow(PublicAuditV2PerformanceBudgetInputError);
  });
});
