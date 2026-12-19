import {
  parsePublicAuditPerformanceMeasurementV1,
  scorePublicAuditPerformanceV1,
  type PublicAuditPerformanceMeasurementV1,
} from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import { PERFORMANCE_COLLECTOR_PROFILES } from "./public-audit-v2-performance-collector-profiles.js";
import {
  mapPerformanceStageRow,
  type PerformanceStageRowContext,
} from "./public-audit-v2-performance-stage-row.js";
import type { PerformanceStageRowSource } from "./public-audit-v2-performance-stage-types.js";

const EVIDENCE_REF = "3f0c9a52-1d7e-4b8a-9c3e-2a6f5d4b1e10";
const OBSERVED_AT = "2026-12-19T10:00:00.000Z";
const CONTEXT = { evidenceRef: EVIDENCE_REF, observedAt: OBSERVED_AT };

/** Mapea y pasa la fila por el parser público de core con la referencia de evidencia de la prueba. */
function mapAndParse(source: PerformanceStageRowSource, context: PerformanceStageRowContext): PublicAuditPerformanceMeasurementV1 {
  const row = mapPerformanceStageRow(source, context);
  return parsePublicAuditPerformanceMeasurementV1(row, { evidenceRefs: [context.evidenceRef] });
}

const MEASURED_VALUES = {
  fcpMs: 300,
  lcpMs: 500,
  tbtMs: 70,
  cls: 0.05,
  ttfbMs: 40,
  transferBytes: 100_000,
};

function measuredMobile(): PerformanceStageRowSource {
  return {
    status: "measured",
    profile: "mobile",
    throttling: PERFORMANCE_COLLECTOR_PROFILES.mobile.throttlingLabel,
    metrics: MEASURED_VALUES,
  };
}

describe("mapPerformanceStageRow", () => {
  it("convierte una medición completa en fila measured con la puntuación de scorePublicAuditPerformanceV1", () => {
    const row = mapAndParse(measuredMobile(), CONTEXT);

    expect(row).toEqual({
      evidenceRef: EVIDENCE_REF,
      profile: "mobile",
      throttling: "mobile_slow_4g_cpu4x",
      status: "measured",
      observedAt: OBSERVED_AT,
      scoringVersion: "scan-performance-v1",
      metrics: MEASURED_VALUES,
      score: scorePublicAuditPerformanceV1(MEASURED_VALUES),
    });
    expect(Number.isInteger(row.score)).toBe(true);
    expect(row.score).toBeGreaterThanOrEqual(0);
    expect(row.score).toBeLessThanOrEqual(100);
  });

  it("usa la limitación de escritorio (none) cuando el perfil es escritorio", () => {
    const row = mapAndParse(
      {
        status: "measured",
        profile: "desktop",
        throttling: PERFORMANCE_COLLECTOR_PROFILES.desktop.throttlingLabel,
        metrics: MEASURED_VALUES,
      },
      CONTEXT,
    );

    expect(row.profile).toBe("desktop");
    expect(row.throttling).toBe("none");
    expect(row.status).toBe("measured");
  });

  it("degrada a not_measured_failed con métricas y puntuación null si la puntuación no se puede calcular", () => {
    const row = mapAndParse(
      { ...measuredMobile(), metrics: { ...MEASURED_VALUES, fcpMs: -1 } } as PerformanceStageRowSource,
      CONTEXT,
    );

    expect(row.status).toBe("not_measured_failed");
    expect(row.score).toBeNull();
    expect(row.metrics).toEqual({
      fcpMs: null,
      lcpMs: null,
      tbtMs: null,
      cls: null,
      ttfbMs: null,
      transferBytes: null,
    });
  });

  it("deja métricas y puntuación null en not_measured_budget y conserva el perfil y la limitación", () => {
    const row = mapAndParse(
      {
        status: "not_measured_budget",
        profile: "mobile",
        throttling: "mobile_slow_4g_cpu4x",
      },
      CONTEXT,
    );

    expect(row).toEqual({
      evidenceRef: EVIDENCE_REF,
      profile: "mobile",
      throttling: "mobile_slow_4g_cpu4x",
      status: "not_measured_budget",
      observedAt: OBSERVED_AT,
      scoringVersion: "scan-performance-v1",
      metrics: { fcpMs: null, lcpMs: null, tbtMs: null, cls: null, ttfbMs: null, transferBytes: null },
      score: null,
    });
  });

  it("deja métricas y puntuación null en not_measured_failed", () => {
    const row = mapAndParse(
      { status: "not_measured_failed", profile: "desktop", throttling: "none" },
      CONTEXT,
    );

    expect(row.status).toBe("not_measured_failed");
    expect(row.score).toBeNull();
    expect(row.throttling).toBe("none");
    expect(Object.values(row.metrics).every((value) => value === null)).toBe(true);
  });

  it("no altera el instante ni la referencia de evidencia inyectados", () => {
    const row = mapAndParse(
      { status: "not_measured_failed", profile: "mobile", throttling: "mobile_slow_4g_cpu4x" },
      { evidenceRef: "8d1e2f3a-4b5c-4d6e-8f70-123456789abc", observedAt: "2026-12-19T11:30:00.000Z" },
    );

    expect(row.evidenceRef).toBe("8d1e2f3a-4b5c-4d6e-8f70-123456789abc");
    expect(row.observedAt).toBe("2026-12-19T11:30:00.000Z");
  });
});
