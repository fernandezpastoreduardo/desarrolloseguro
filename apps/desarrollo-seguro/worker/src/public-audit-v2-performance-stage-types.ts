import type {
  PublicAuditPerformanceMeasurementV1,
  PublicAuditPerformanceStatusV1,
} from "@desarrolloseguro/core";
import type {
  PerformanceBudgetInputErrorCode,
  PerformanceBudgetProfile,
  PerformanceBudgetUsage,
  PerformanceProfileUsage,
} from "./public-audit-v2-performance-budget-types.js";
import type { PerformanceCaptureIssue } from "./public-audit-v2-performance-collector-capture.js";
import type { PerformanceCollectorThrottlingLabel } from "./public-audit-v2-performance-collector-profiles.js";
import type {
  PerformanceBudgetExhaustedDimension,
  PerformanceCollectorFailureCode,
  PerformanceErrorClass,
  PerformanceMetricKey,
  PublicAuditV2PerformanceMeasuredValues,
  PublicAuditV2PerformancePartialValues,
} from "./public-audit-v2-performance-collector-types.js";

/**
 * Tipos de la etapa de rendimiento V2 (tarea 7a de agentic-guidelines/desarrollo-seguro/public-audit-v2-performance-lab.md).
 * Solo tipos: sin navegador, sin reloj y sin efectos.
 */

/**
 * Entrada del mapeo a fila: el resultado de un perfil ya medido o no medido. Un resultado del colector la cumple tal
 * cual; las no mediciones de la etapa (presupuesto de entrada o error inesperado) se construyen como `not_measured_failed`.
 */
export type PerformanceStageRowSource =
  | {
      readonly status: "measured";
      readonly profile: PerformanceBudgetProfile;
      readonly throttling: PerformanceCollectorThrottlingLabel;
      readonly metrics: PublicAuditV2PerformanceMeasuredValues;
    }
  | {
      readonly status: "measured_partial";
      readonly profile: PerformanceBudgetProfile;
      readonly throttling: PerformanceCollectorThrottlingLabel;
      readonly metrics: PublicAuditV2PerformancePartialValues;
    }
  | {
      readonly status: "not_measured_budget" | "not_measured_failed";
      readonly profile: PerformanceBudgetProfile;
      readonly throttling: PerformanceCollectorThrottlingLabel;
    };

/** Código cerrado del diagnóstico de un perfil. Nunca contiene URLs, mensajes de error ni valores de la página. */
export type PerformanceStageDiagnosticCode =
  | "measured"
  | "partial_time_limit"
  | "budget_exhausted"
  | "collector_failed"
  | "score_unavailable"
  | "budget_input_invalid"
  | "collector_threw"
  | "run_failed";

/** Diagnóstico seguro de un perfil: códigos cerrados y cifras de consumo. */
export type PerformanceStageProfileDiagnostic = {
  readonly profile: PerformanceBudgetProfile;
  readonly status: PublicAuditPerformanceStatusV1;
  readonly code: PerformanceStageDiagnosticCode;
  readonly budgetDimension: PerformanceBudgetExhaustedDimension | null;
  readonly failureCode: PerformanceCollectorFailureCode | null;
  readonly errorClass: PerformanceErrorClass | null;
  readonly captureIssue: PerformanceCaptureIssue | null;
  readonly missingMetrics: readonly PerformanceMetricKey[];
  readonly budgetInputErrorCode: PerformanceBudgetInputErrorCode | null;
  readonly usage: PerformanceProfileUsage | null;
};

/**
 * Resultado de la etapa: exactamente dos filas, en el orden de `PERFORMANCE_BUDGET_PROFILES` (móvil y escritorio), un
 * diagnóstico por fila y el consumo agregado de la etapa.
 */
export type PublicAuditV2PerformanceStageResult = {
  readonly rows: readonly [PublicAuditPerformanceMeasurementV1, PublicAuditPerformanceMeasurementV1];
  readonly diagnostics: readonly [PerformanceStageProfileDiagnostic, PerformanceStageProfileDiagnostic];
  readonly stageUsage: PerformanceBudgetUsage;
};
