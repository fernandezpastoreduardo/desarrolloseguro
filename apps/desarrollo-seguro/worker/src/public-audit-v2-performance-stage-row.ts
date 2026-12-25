import {
  scorePublicAuditPerformanceV1,
  type PublicAuditPerformanceMeasurementV1,
  type PublicAuditPerformanceMetricsV1,
} from "@desarrolloseguro/core";
import type { PerformanceStageRowSource } from "./public-audit-v2-performance-stage-types.js";

/**
 * Mapeo de un resultado de perfil a UNA fila `performance_measurement` (tarea 7a, P5 y P7 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-performance-lab.md). Módulo puro.
 *
 * - `measured`: todas las métricas con valor; la puntuación sale de `scorePublicAuditPerformanceV1`. Si esa función no
 *   puede puntuar (devuelve `null`), la medición no se publica como `measured` (P5): la fila sale `not_measured_failed`
 *   con métricas y puntuación `null`. Nunca se publica una puntuación inventada.
 * - `measured_partial`: lo observado hasta el corte por tiempo, sin puntuación.
 * - `not_measured_budget` / `not_measured_failed`: métricas y puntuación `null`.
 *
 * `evidenceRef` y `observedAt` los inyecta quien llama. La validación con el parser de core queda pendiente (ver spec).
 */

export type PerformanceStageRowContext = {
  readonly evidenceRef: string;
  readonly observedAt: string;
};

/** Mapea un resultado de perfil a su fila del contrato (P7). */
export function mapPerformanceStageRow(
  source: PerformanceStageRowSource,
  context: PerformanceStageRowContext,
): PublicAuditPerformanceMeasurementV1 {
  const base = {
    evidenceRef: context.evidenceRef,
    profile: source.profile,
    throttling: source.throttling,
    observedAt: context.observedAt,
    scoringVersion: "scan-performance-v1",
  } as const;

  if (source.status === "measured_partial") {
    return { ...base, status: source.status, metrics: { ...source.metrics }, score: null };
  }

  if (source.status !== "measured") {
    return {
      ...base,
      status: source.status,
      metrics: emptyMetrics(),
      score: null,
    };
  }

  const metrics = {
    fcpMs: source.metrics.fcpMs,
    lcpMs: source.metrics.lcpMs,
    tbtMs: source.metrics.tbtMs,
    cls: source.metrics.cls,
    ttfbMs: source.metrics.ttfbMs,
    transferBytes: source.metrics.transferBytes,
  };
  const score = scorePublicAuditPerformanceV1(metrics satisfies PublicAuditPerformanceMetricsV1);
  if (score === null) {
    return { ...base, status: "not_measured_failed", metrics: emptyMetrics(), score: null };
  }
  return { ...base, status: "measured", metrics, score };
}

function emptyMetrics() {
  return {
    fcpMs: null,
    lcpMs: null,
    tbtMs: null,
    cls: null,
    ttfbMs: null,
    transferBytes: null,
  } as const;
}
