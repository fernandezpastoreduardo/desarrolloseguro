import type { PublicAuditPerformanceMetricKeyV1, PublicAuditPerformanceProfileV1 } from "@desarrolloseguro/core/public-audit-performance-measurement-v1";

export type PerformanceRating = "good" | "improvable" | "poor";

/**
 * Umbrales públicos de Core Web Vitals (web.dev) y, para el bloqueo (TBT) y el primer byte (TTFB), los de Lighthouse y
 * web.dev: bueno hasta el primer valor, malo por encima del segundo. El peso transferido no tiene umbral público: sin valoración.
 * Es solo una lectura de ayuda; no cambia la nota.
 */
const THRESHOLDS: Readonly<Partial<Record<PublicAuditPerformanceMetricKeyV1, readonly [number, number]>>> = {
  fcpMs: [1800, 3000],
  lcpMs: [2500, 4000],
  cls: [0.1, 0.25],
  tbtMs: [200, 600],
  ttfbMs: [800, 1800],
};

/** La página enlazada de TBT publica umbrales distintos para escritorio. */
const DESKTOP_TBT: readonly [number, number] = [150, 350];

export function ratePerformanceMetric(
  key: PublicAuditPerformanceMetricKeyV1, value: number, profile: PublicAuditPerformanceProfileV1,
): PerformanceRating | null {
  const limits = key === "tbtMs" && profile === "desktop" ? DESKTOP_TBT : THRESHOLDS[key];
  if (limits === undefined) return null;
  if (value <= limits[0]) return "good";
  return value <= limits[1] ? "improvable" : "poor";
}
