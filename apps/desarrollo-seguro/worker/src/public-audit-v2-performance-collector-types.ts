import type { PerformanceBudgetDimension, PerformanceBudgetProfile, PerformanceProfileUsage } from "./public-audit-v2-performance-budget-types.js";
import type { PerformanceCollectorThrottlingLabel } from "./public-audit-v2-performance-collector-profiles.js";
import type { PerformanceCaptureIssue } from "./public-audit-v2-performance-collector-capture.js";
import type { PublicAuditV2PerformanceMetrics } from "./public-audit-v2-performance-metrics-types.js";

/** Métricas con valor, cuando el perfil se mide por completo (P5: sin valores completos no hay `measured`). */
export type PublicAuditV2PerformanceMeasuredValues = {
  readonly fcpMs: number;
  readonly lcpMs: number;
  readonly tbtMs: number;
  readonly cls: number;
  readonly ttfbMs: number;
  readonly transferBytes: number;
};

export type PerformanceMetricKey = keyof PublicAuditV2PerformanceMetrics;

/** Lo observado hasta un corte por tiempo: FCP, LCP y CLS siempre; el resto, valor o `null`. */
export type PublicAuditV2PerformancePartialValues = PublicAuditV2PerformanceMetrics & {
  readonly fcpMs: number;
  readonly lcpMs: number;
  readonly cls: number;
};

/** Cupos que producen `not_measured_budget`: peticiones y bytes, del perfil o de la etapa. */
export type PerformanceBudgetExhaustedDimension = Exclude<PerformanceBudgetDimension, "time">;

/**
 * Códigos cerrados de fallo de medición (`not_measured_failed`). `time_limit` cubre el tiempo límite del perfil; el
 * criterio 4 de la spec lo trata como fallo, no como cupo.
 */
export type PerformanceCollectorFailureCode =
  | "invalid_target"
  | "session_open_failed"
  | "throttling_failed"
  | "navigation_failed"
  | "time_limit"
  | "capture_failed"
  | "capture_malformed"
  | "byte_count_failed"
  | "incomplete_metrics"
  | "context_close_failed";

/** Clase del error original, sin mensaje ni URL: basta para distinguir un tiempo agotado de un error de protocolo. */
export type PerformanceErrorClass = "timeout" | "target_closed" | "other";

type ProfileResultBase = {
  readonly profile: PerformanceBudgetProfile;
  readonly throttling: PerformanceCollectorThrottlingLabel;
  readonly usage: PerformanceProfileUsage;
};

export type PublicAuditV2PerformanceProfileResult =
  | (ProfileResultBase & {
      readonly status: "measured";
      readonly metrics: PublicAuditV2PerformanceMeasuredValues;
    })
  | (ProfileResultBase & {
      readonly status: "measured_partial";
      readonly metrics: PublicAuditV2PerformancePartialValues;
      /** Clase del error del paso cortado (`timeout`), o `null` si ningún paso falló. */
      readonly errorClass: PerformanceErrorClass | null;
    })
  | (ProfileResultBase & {
      readonly status: "not_measured_budget";
      readonly dimension: PerformanceBudgetExhaustedDimension;
    })
  | (ProfileResultBase & {
      readonly status: "not_measured_failed";
      readonly failureCode: PerformanceCollectorFailureCode;
      readonly errorClass: PerformanceErrorClass | null;
      readonly captureIssue: PerformanceCaptureIssue | null;
      readonly missingMetrics: readonly PerformanceMetricKey[];
    });
