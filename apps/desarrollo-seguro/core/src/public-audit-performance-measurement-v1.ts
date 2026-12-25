/**
 * Contrato publicado de la fila `performance_measurement` (spec «Contrato de salida», P5-P8 y P7 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-performance-lab.md). Solo tipos y constantes:
 * la validación vive en `public-audit-performance-measurement-parser-v1.ts`.
 */

export const PUBLIC_AUDIT_PERFORMANCE_MEASUREMENT_VERSION_V1 = "public-audit-performance-measurement-v1" as const;

/** Etiqueta de versión de los umbrales (P8), sobre las constantes `METRICS` de `scan-performance-score.ts`. */
export const PUBLIC_AUDIT_PERFORMANCE_SCORING_VERSION_V1 = "scan-performance-v1" as const;

export const PUBLIC_AUDIT_PERFORMANCE_PROFILES_V1 = ["mobile", "desktop"] as const;
export type PublicAuditPerformanceProfileV1 = (typeof PUBLIC_AUDIT_PERFORMANCE_PROFILES_V1)[number];

export const PUBLIC_AUDIT_PERFORMANCE_THROTTLINGS_V1 = ["mobile_slow_4g_cpu4x", "none"] as const;
export type PublicAuditPerformanceThrottlingV1 = (typeof PUBLIC_AUDIT_PERFORMANCE_THROTTLINGS_V1)[number];

export const PUBLIC_AUDIT_PERFORMANCE_STATUSES_V1 = [
  "measured",
  "not_measured_budget",
  "not_measured_failed",
  "measured_partial",
] as const;
export type PublicAuditPerformanceStatusV1 = (typeof PUBLIC_AUDIT_PERFORMANCE_STATUSES_V1)[number];

export const PUBLIC_AUDIT_PERFORMANCE_METRIC_KEYS_V1 = [
  "fcpMs",
  "lcpMs",
  "tbtMs",
  "cls",
  "ttfbMs",
  "transferBytes",
] as const;
export type PublicAuditPerformanceMetricKeyV1 = (typeof PUBLIC_AUDIT_PERFORMANCE_METRIC_KEYS_V1)[number];

/**
 * En una fila `measured_partial` (corte por tiempo) estas métricas son cotas inferiores: el valor final es igual o mayor.
 * El resto (FCP y TTFB) ya es definitivo cuando existe.
 */
export const PUBLIC_AUDIT_PERFORMANCE_PARTIAL_LOWER_BOUND_KEYS_V1 = [
  "lcpMs",
  "cls",
  "tbtMs",
  "transferBytes",
] as const satisfies readonly PublicAuditPerformanceMetricKeyV1[];

/**
 * Valores de P4. Cada métrica es número cuando la medición es `measured` y `null` en cualquier `not_measured_*`.
 * En `measured_partial` hay siempre FCP, LCP y CLS; TBT, TTFB y peso pueden ser `null`.
 */
export type PublicAuditPerformanceMetricsV1 = Record<PublicAuditPerformanceMetricKeyV1, number | null>;

type PublicAuditPerformanceMeasurementBaseV1 = {
  evidenceRef: string;
  profile: PublicAuditPerformanceProfileV1;
  throttling: PublicAuditPerformanceThrottlingV1;
  observedAt: string;
  scoringVersion: typeof PUBLIC_AUDIT_PERFORMANCE_SCORING_VERSION_V1;
};

export type PublicAuditMeasuredPerformanceV1 = PublicAuditPerformanceMeasurementBaseV1 & {
  status: "measured";
  metrics: Record<PublicAuditPerformanceMetricKeyV1, number>;
  score: number;
};

/** Corte por tiempo con FCP, LCP y CLS ya observados: se muestra y no puntúa. */
export type PublicAuditPartialPerformanceV1 = PublicAuditPerformanceMeasurementBaseV1 & {
  status: "measured_partial";
  metrics: PublicAuditPerformanceMetricsV1 & { fcpMs: number; lcpMs: number; cls: number };
  score: null;
};

export type PublicAuditNotMeasuredPerformanceV1 = PublicAuditPerformanceMeasurementBaseV1 & {
  status: Exclude<PublicAuditPerformanceStatusV1, "measured" | "measured_partial">;
  metrics: Record<PublicAuditPerformanceMetricKeyV1, null>;
  score: null;
};

/** Fila `performance_measurement` de un perfil dentro del informe V2 (P7). */
export type PublicAuditPerformanceMeasurementV1 =
  | PublicAuditMeasuredPerformanceV1
  | PublicAuditPartialPerformanceV1
  | PublicAuditNotMeasuredPerformanceV1;
