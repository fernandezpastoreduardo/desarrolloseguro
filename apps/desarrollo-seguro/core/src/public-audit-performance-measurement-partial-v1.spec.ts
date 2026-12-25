import { describe, expect, it } from "vitest";
import { performanceDimensionV3 } from "./public-audit-performance-dimension-v3.js";
import { parsePublicAuditPerformanceMeasurementV1 } from "./public-audit-performance-measurement-parser-v1.js";
import {
  PUBLIC_AUDIT_PERFORMANCE_PARTIAL_LOWER_BOUND_KEYS_V1,
  PUBLIC_AUDIT_PERFORMANCE_STATUSES_V1,
} from "./public-audit-performance-measurement-v1.js";

/* Fila `measured_partial`: lo observado hasta el corte por tiempo. Estado aditivo: se muestra y no puntúa. */

const base = {
  evidenceRef: "11111111-1111-4111-8111-111111111111",
  profile: "mobile",
  throttling: "mobile_slow_4g_cpu4x",
  observedAt: "2026-12-25T10:00:00.000Z",
  scoringVersion: "scan-performance-v1",
} as const;

const METRICS = { fcpMs: 2_000, lcpMs: 39_200, tbtMs: 676, cls: 0.026, ttfbMs: 640, transferBytes: 11_000_000 };
const partial = () => ({ ...base, status: "measured_partial", metrics: { ...METRICS }, score: null });
const measured = () => ({ ...base, status: "measured", metrics: { ...METRICS }, score: 40 });

describe("performance_measurement parcial", () => {
  it("añade el estado al final sin cambiar los existentes", () => {
    expect(PUBLIC_AUDIT_PERFORMANCE_STATUSES_V1).toEqual([
      "measured", "not_measured_budget", "not_measured_failed", "measured_partial",
    ]);
  });

  it("acepta una fila parcial con los valores observados y sin puntuación", () => {
    expect(parsePublicAuditPerformanceMeasurementV1(partial())).toEqual(partial());
  });

  it("admite sin dato TBT, TTFB y peso, y tiempos que superan los 60 s de una fila completa", () => {
    const row = { ...partial(), metrics: { ...METRICS, lcpMs: 66_000, tbtMs: null, ttfbMs: null, transferBytes: null } };
    expect(parsePublicAuditPerformanceMeasurementV1(row)).toEqual(row);
  });

  it.each(["fcpMs", "lcpMs", "cls"] as const)("rechaza una fila parcial sin %s", (key) => {
    expect(() => parsePublicAuditPerformanceMeasurementV1({ ...partial(), metrics: { ...METRICS, [key]: null } })).toThrow();
  });

  it("rechaza una fila parcial con puntuación", () => {
    expect(() => parsePublicAuditPerformanceMeasurementV1({ ...partial(), score: 0 })).toThrow();
  });

  it("LCP, CLS, TBT y peso son cotas inferiores; FCP y TTFB no", () => {
    expect(PUBLIC_AUDIT_PERFORMANCE_PARTIAL_LOWER_BOUND_KEYS_V1).toEqual(["lcpMs", "cls", "tbtMs", "transferBytes"]);
  });

  it("una fila anterior se lee idéntica", () => {
    expect(parsePublicAuditPerformanceMeasurementV1(measured())).toEqual(measured());
  });

  it("un perfil parcial deja la dimensión de rendimiento sin evaluar", () => {
    const desktop = { ...measured(), profile: "desktop", throttling: "none" };
    const rows = [parsePublicAuditPerformanceMeasurementV1(partial()), parsePublicAuditPerformanceMeasurementV1(desktop)];
    expect(performanceDimensionV3(rows)).toEqual({ status: "not_evaluated" });
  });
});
