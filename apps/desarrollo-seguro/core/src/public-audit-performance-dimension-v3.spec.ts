import { describe, expect, it } from "vitest";
import type { PublicAuditPerformanceMeasurementV1 } from "./public-audit-performance-measurement-v1.js";
import { performanceDimensionV3 } from "./public-audit-performance-dimension-v3.js";

const METRICS = { fcpMs: 1000, lcpMs: 2000, tbtMs: 100, cls: 0.05, ttfbMs: 500, transferBytes: 500_000 };
const BASE = { observedAt: "2026-12-22T10:00:00.000Z", scoringVersion: "scan-performance-v1" as const };

const measured = (profile: "mobile" | "desktop", score: number): PublicAuditPerformanceMeasurementV1 => ({
  ...BASE,
  evidenceRef: `perf-${profile}`,
  profile,
  throttling: profile === "mobile" ? "mobile_slow_4g_cpu4x" : "none",
  status: "measured",
  metrics: METRICS,
  score,
});

const notMeasured = (profile: "mobile" | "desktop"): PublicAuditPerformanceMeasurementV1 => ({
  ...BASE,
  evidenceRef: `perf-${profile}`,
  profile,
  throttling: profile === "mobile" ? "mobile_slow_4g_cpu4x" : "none",
  status: "not_measured_budget",
  metrics: { fcpMs: null, lcpMs: null, tbtMs: null, cls: null, ttfbMs: null, transferBytes: null },
  score: null,
});

describe("performanceDimensionV3", () => {
  it("usa la media redondeada de las puntuaciones medidas de móvil y escritorio", () => {
    expect(performanceDimensionV3([measured("mobile", 70), measured("desktop", 91)])).toEqual({ status: "scored", score: 81 });
    expect(performanceDimensionV3([measured("desktop", 91), measured("mobile", 70)])).toEqual({ status: "scored", score: 81 });
  });

  it("no evalúa la dimensión si cualquier perfil no está medido, sin sustituir ni penalizar", () => {
    expect(performanceDimensionV3([measured("mobile", 70), notMeasured("desktop")])).toEqual({ status: "not_evaluated" });
    expect(performanceDimensionV3([notMeasured("mobile"), measured("desktop", 90)])).toEqual({ status: "not_evaluated" });
  });

  it("rechaza filas que no son exactamente un móvil y un escritorio", () => {
    expect(() => performanceDimensionV3([measured("mobile", 70)])).toThrow("public_audit_performance_dimension_v3_invalid");
    expect(() => performanceDimensionV3([measured("mobile", 70), measured("mobile", 71)]))
      .toThrow("public_audit_performance_dimension_v3_invalid");
  });
});
