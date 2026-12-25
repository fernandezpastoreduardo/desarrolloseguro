import {
  type PublicAuditPerformanceMetricKeyV1,
  type PublicAuditPerformanceProfileV1,
  type PublicAuditPerformanceThrottlingV1,
} from "./public-audit-performance-measurement-v1.js";

/** Rango aceptado para cada métrica de una fila `measured`. */
export type PublicAuditPerformanceMetricRangeV1 = {
  minimum: number;
  maximum: number;
  integer: boolean;
};

const ONE_MIB = 1024 * 1024;

/**
 * Cotas del contrato. Tiempos: 60 s, límite duro por perfil de P6. Peso: 24 MiB recibidos por perfil de P6.
 * CLS: cota de 10; la spec no fija máximo, así que es una decisión de este contrato (ver informe de la tarea).
 */
export const PUBLIC_AUDIT_PERFORMANCE_METRIC_RANGES_V1: Readonly<
  Record<PublicAuditPerformanceMetricKeyV1, PublicAuditPerformanceMetricRangeV1>
> = {
  fcpMs: { minimum: 0, maximum: 60_000, integer: false },
  lcpMs: { minimum: 0, maximum: 60_000, integer: false },
  tbtMs: { minimum: 0, maximum: 60_000, integer: false },
  ttfbMs: { minimum: 0, maximum: 60_000, integer: false },
  cls: { minimum: 0, maximum: 10, integer: false },
  transferBytes: { minimum: 0, maximum: 24 * ONE_MIB, integer: true },
};

/** En `measured_partial` los tiempos pueden pasar de 60 s: el corte llega a los 65 s y la lectura añade hasta 5 s. */
export const PUBLIC_AUDIT_PERFORMANCE_PARTIAL_TIME_MAX_MS_V1 = 75_000;

/** Puntuación entera 0-100 (`scoreScanPerformance` redondea a entero). */
export const PUBLIC_AUDIT_PERFORMANCE_SCORE_RANGE_V1 = { minimum: 0, maximum: 100 } as const;

/** Limitación fija por perfil (P1 y P7): móvil aplica la limitación, escritorio no. */
export const PUBLIC_AUDIT_PERFORMANCE_THROTTLING_BY_PROFILE_V1: Readonly<
  Record<PublicAuditPerformanceProfileV1, PublicAuditPerformanceThrottlingV1>
> = {
  mobile: "mobile_slow_4g_cpu4x",
  desktop: "none",
};
