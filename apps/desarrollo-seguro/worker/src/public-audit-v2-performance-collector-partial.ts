import { mapPerformanceCapture } from "./public-audit-v2-performance-collector-capture.js";
import type { PerformanceCaptureReading } from "./public-audit-v2-performance-collector-session.js";
import type { PublicAuditV2PerformancePartialValues } from "./public-audit-v2-performance-collector-types.js";
import { computePublicAuditV2PartialPerformanceMetrics } from "./public-audit-v2-performance-metrics-aggregate.js";
import type { PublicAuditV2FinishedRequestInput } from "./public-audit-v2-performance-metrics-types.js";

/**
 * Corte por tiempo: decide si lo observado basta para una medición parcial y limita la lectura de una página que
 * todavía está cargando. Nunca completa ni extrapola un valor.
 */

/** Espera máxima de la lectura tras el corte: `page.evaluate` no tiene límite propio y la página puede no responder. */
export const PERFORMANCE_PARTIAL_CAPTURE_TIMEOUT_MS = 5_000;

/** Holgura para dar por agotado el tiempo cuando el temporizador de la navegación vence unos ms antes. */
export const PERFORMANCE_CUT_TOLERANCE_MS = 100;

export function readCaptureWithin(
  read: () => Promise<PerformanceCaptureReading>,
): Promise<PerformanceCaptureReading> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("performance_partial_capture_timeout")), PERFORMANCE_PARTIAL_CAPTURE_TIMEOUT_MS);
    read().then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** Valores parciales, o `null` si falta FCP, LCP o CLS. Con un recuento de bytes fallido el peso queda sin dato. */
export function partialPerformanceValues(
  reading: PerformanceCaptureReading,
  finishedRequests: readonly PublicAuditV2FinishedRequestInput[],
): PublicAuditV2PerformancePartialValues | null {
  const mapped = mapPerformanceCapture(reading.raw);
  if (!mapped.ok) return null;
  const metrics = computePublicAuditV2PartialPerformanceMetrics({ ...mapped.input, finishedRequests });
  const { fcpMs, lcpMs, cls } = metrics;
  if (fcpMs === null || lcpMs === null || cls === null) return null;
  return { ...metrics, fcpMs, lcpMs, cls, transferBytes: reading.byteCountsComplete ? metrics.transferBytes : null };
}
