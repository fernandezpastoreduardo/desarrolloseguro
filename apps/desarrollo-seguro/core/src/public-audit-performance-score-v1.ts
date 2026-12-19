import type { PublicAuditPerformanceMetricsV1 } from "./public-audit-performance-measurement-v1.js";
import { scoreScanPerformance } from "./scan-performance-score.js";

/**
 * Puntuación de rendimiento 0-100 de una medición V2 (P8 de public-audit-v2-performance-lab.md).
 * Reutiliza sin cambios los umbrales y ponderaciones de `scan-performance-score.ts` (etiqueta `scan-performance-v1`),
 * también para escritorio: decisión del desarrollador (pregunta abierta 5, 2026-12-19).
 *
 * Devuelve `null` si cualquier métrica es `null` o no es un número finito no negativo. Nunca sustituye valores.
 */
export function scorePublicAuditPerformanceV1(metrics: PublicAuditPerformanceMetricsV1): number | null {
  const result = scoreScanPerformance({
    fcpMs: metrics.fcpMs,
    lcpMs: metrics.lcpMs,
    tbtMs: metrics.tbtMs,
    cls: metrics.cls,
    ttfbMs: metrics.ttfbMs,
    transferBytes: metrics.transferBytes,
  });
  return result?.score ?? null;
}
