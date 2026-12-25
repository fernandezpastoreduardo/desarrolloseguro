import { computeLargestContentfulPaintMs, computeFirstContentfulPaintMs } from "./public-audit-v2-performance-metrics-fcp-lcp.js";
import { computeCumulativeLayoutShift } from "./public-audit-v2-performance-metrics-cls.js";
import { computeTotalBlockingTimeMs } from "./public-audit-v2-performance-metrics-tbt.js";
import { computeTimeToFirstByteMs } from "./public-audit-v2-performance-metrics-ttfb.js";
import { computeTransferredWeightBytes } from "./public-audit-v2-performance-metrics-weight.js";
import { computeMeasurementWindowEndMs } from "./public-audit-v2-performance-metrics-window.js";
import type {
  PublicAuditV2PerformanceMetrics,
  PublicAuditV2PerformanceMetricsInput,
} from "./public-audit-v2-performance-metrics-types.js";

/**
 * Calcula las seis métricas de P4 desde entradas ya recogidas. Función pura: no toca el navegador.
 *
 * Cada métrica se calcula por separado. Si su entrada falta o es inválida, sale `null` sin afectar a las demás
 * (la decisión de publicar o no la toma la etapa, no este módulo). Sin `loadEventEndMs` válido no hay ventana,
 * así que FCP, LCP, CLS y TBT también salen `null`; TTFB y peso no dependen de la ventana.
 */
export function computePublicAuditV2PerformanceMetrics(
  input: PublicAuditV2PerformanceMetricsInput,
): PublicAuditV2PerformanceMetrics {
  return computeWithinWindow(input, computeMeasurementWindowEndMs(input.loadEventEndMs));
}

/**
 * Lectura tomada en un corte por tiempo. Sin `load` (`loadEventEndMs` 0) la ventana sigue abierta y cuenta todo lo
 * observado; con `load`, se aplica la ventana normal. LCP, CLS, TBT y peso son entonces cotas inferiores.
 */
export function computePublicAuditV2PartialPerformanceMetrics(
  input: PublicAuditV2PerformanceMetricsInput,
): PublicAuditV2PerformanceMetrics {
  const windowEndMs = input.loadEventEndMs === 0
    ? Number.MAX_SAFE_INTEGER
    : computeMeasurementWindowEndMs(input.loadEventEndMs);
  return computeWithinWindow(input, windowEndMs);
}

function computeWithinWindow(
  input: PublicAuditV2PerformanceMetricsInput,
  windowEndMs: number | null,
): PublicAuditV2PerformanceMetrics {
  const fcpMs = windowEndMs === null ? null : computeFirstContentfulPaintMs(input.paints, windowEndMs);

  return {
    fcpMs,
    lcpMs: windowEndMs === null ? null : computeLargestContentfulPaintMs(input.largestContentfulPaints, windowEndMs),
    tbtMs: windowEndMs === null ? null : computeTotalBlockingTimeMs(input.longTasks, fcpMs, windowEndMs),
    cls: windowEndMs === null ? null : computeCumulativeLayoutShift(input.layoutShifts, windowEndMs),
    ttfbMs: computeTimeToFirstByteMs(input.navigations),
    transferBytes: computeTransferredWeightBytes(input.finishedRequests),
  };
}
