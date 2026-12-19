import { describe, expect, it } from "vitest";
import { mapPerformanceCapture } from "./public-audit-v2-performance-collector-capture.js";

const ALL_TYPES = ["paint", "largest-contentful-paint", "layout-shift", "longtask"];

function validCapture(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    observedTypes: ALL_TYPES,
    paints: [{ name: "first-contentful-paint", startTime: 300 }],
    largestContentfulPaints: [{ startTime: 500 }],
    layoutShifts: [{ startTime: 1500, value: 0.05, hadRecentInput: false }],
    longTasks: [{ startTime: 400, duration: 120 }],
    navigations: [{ startTime: 0, responseStart: 40, loadEventEnd: 1000 }],
    ...overrides,
  };
}

describe("mapPerformanceCapture (lectura de la página, no confiable)", () => {
  it("convierte una captura completa en entradas planas para las métricas", () => {
    const mapped = mapPerformanceCapture(validCapture());
    expect(mapped).toEqual({
      ok: true,
      input: {
        loadEventEndMs: 1000,
        paints: [{ name: "first-contentful-paint", startTime: 300 }],
        largestContentfulPaints: [{ startTime: 500 }],
        layoutShifts: [{ startTime: 1500, value: 0.05, hadRecentInput: false }],
        longTasks: [{ startTime: 400, duration: 120 }],
        navigations: [{ startTime: 0, responseStart: 40 }],
      },
    });
  });

  it("rechaza una lectura que no es un objeto", () => {
    expect(mapPerformanceCapture(null)).toEqual({ ok: false, issue: "capture_not_object" });
    expect(mapPerformanceCapture([])).toEqual({ ok: false, issue: "capture_not_object" });
  });

  it("rechaza una captura si falta algún tipo observado (no se confunde con una lista vacía)", () => {
    const withoutLayoutShift = validCapture({ observedTypes: ["paint", "largest-contentful-paint", "longtask"] });
    expect(mapPerformanceCapture(withoutLayoutShift)).toEqual({ ok: false, issue: "observer_unsupported" });
    expect(mapPerformanceCapture(validCapture({ observedTypes: "paint" }))).toEqual({ ok: false, issue: "observer_unsupported" });
  });

  it("rechaza si no hay exactamente una entrada de navegación", () => {
    expect(mapPerformanceCapture(validCapture({ navigations: [] }))).toEqual({ ok: false, issue: "navigation_entry_count" });
    const twice = [{ startTime: 0, responseStart: 1, loadEventEnd: 2 }, { startTime: 0, responseStart: 1, loadEventEnd: 2 }];
    expect(mapPerformanceCapture(validCapture({ navigations: twice }))).toEqual({ ok: false, issue: "navigation_entry_count" });
  });

  it("rechaza una lista que no es array o que contiene algo que no es objeto", () => {
    expect(mapPerformanceCapture(validCapture({ paints: "x" }))).toEqual({ ok: false, issue: "entry_list_malformed" });
    expect(mapPerformanceCapture(validCapture({ longTasks: [null] }))).toEqual({ ok: false, issue: "entry_list_malformed" });
  });

  it("rechaza un campo con tipo incorrecto en vez de sustituirlo", () => {
    expect(mapPerformanceCapture(validCapture({ paints: [{ name: 1, startTime: 300 }] }))).toEqual({
      ok: false,
      issue: "entry_field_malformed",
    });
    expect(mapPerformanceCapture(validCapture({ layoutShifts: [{ startTime: 1, value: 0.1, hadRecentInput: "no" }] }))).toEqual({
      ok: false,
      issue: "entry_field_malformed",
    });
    expect(mapPerformanceCapture(validCapture({ navigations: [{ startTime: 0, responseStart: 1, loadEventEnd: "2" }] }))).toEqual({
      ok: false,
      issue: "entry_field_malformed",
    });
  });
});
