import type { PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core";
import {
  PublicAuditV2PerformanceBudgetInputError,
  type PerformanceBudgetProfile,
} from "./public-audit-v2-performance-budget-types.js";
import type {
  PerformanceErrorClass,
  PublicAuditV2PerformanceProfileResult,
} from "./public-audit-v2-performance-collector-types.js";
import { classifyPerformanceError } from "./public-audit-v2-performance-collector.js";
import type { PerformanceStageProfileDiagnostic } from "./public-audit-v2-performance-stage-types.js";

/**
 * Diagnóstico seguro por perfil de la etapa (tarea 7a). Solo códigos cerrados y cifras de consumo: no incluye URLs,
 * mensajes de error, cabeceras ni valores de la página. Un error desconocido se reduce a `collector_threw` sin su texto.
 */

const EMPTY_DIAGNOSTIC_FIELDS = {
  budgetDimension: null,
  failureCode: null,
  errorClass: null,
  captureIssue: null,
  missingMetrics: [],
  budgetInputErrorCode: null,
  usage: null,
} as const;

/** Diagnóstico de un resultado del colector, con la fila ya mapeada (una medición sin puntuación degrada la fila). */
export function diagnosticFromProfileResult(
  result: PublicAuditV2PerformanceProfileResult,
  row: PublicAuditPerformanceMeasurementV1,
): PerformanceStageProfileDiagnostic {
  if (result.status === "measured") {
    if (row.status !== "measured") {
      return { ...EMPTY_DIAGNOSTIC_FIELDS, profile: result.profile, status: row.status, code: "score_unavailable", usage: result.usage };
    }
    return { ...EMPTY_DIAGNOSTIC_FIELDS, profile: result.profile, status: row.status, code: "measured", usage: result.usage };
  }
  if (result.status === "measured_partial") {
    return {
      ...EMPTY_DIAGNOSTIC_FIELDS,
      profile: result.profile,
      status: row.status,
      code: "partial_time_limit",
      failureCode: "time_limit",
      errorClass: result.errorClass,
      usage: result.usage,
    };
  }
  if (result.status === "not_measured_budget") {
    return {
      ...EMPTY_DIAGNOSTIC_FIELDS,
      profile: result.profile,
      status: row.status,
      code: "budget_exhausted",
      budgetDimension: result.dimension,
      usage: result.usage,
    };
  }
  return {
    ...EMPTY_DIAGNOSTIC_FIELDS,
    profile: result.profile,
    status: row.status,
    code: "collector_failed",
    failureCode: result.failureCode,
    errorClass: result.errorClass,
    captureIssue: result.captureIssue,
    missingMetrics: result.missingMetrics,
    usage: result.usage,
  };
}

/**
 * Diagnóstico de un perfil cuando falla la ejecución completa (lanzamiento del navegador, etapa o cierre): sin
 * medición ni cupo, solo el código cerrado `run_failed` y la clase del error.
 */
export function runFailedDiagnostic(
  profile: PerformanceBudgetProfile,
  errorClass: PerformanceErrorClass,
): PerformanceStageProfileDiagnostic {
  return { ...EMPTY_DIAGNOSTIC_FIELDS, profile, status: "not_measured_failed", code: "run_failed", errorClass };
}

/**
 * Diagnóstico de una excepción que escapa del colector o del presupuesto. Solo se conserva el código del error de
 * entrada del presupuesto; cualquier otro error se reduce a `collector_threw`, sin mensaje.
 */
export function diagnosticFromThrownError(
  profile: PerformanceBudgetProfile,
  error: unknown,
): PerformanceStageProfileDiagnostic {
  if (error instanceof PublicAuditV2PerformanceBudgetInputError) {
    return {
      ...EMPTY_DIAGNOSTIC_FIELDS,
      profile,
      status: "not_measured_failed",
      code: "budget_input_invalid",
      budgetInputErrorCode: error.code,
    };
  }
  return {
    ...EMPTY_DIAGNOSTIC_FIELDS,
    profile,
    status: "not_measured_failed",
    code: "collector_threw",
    errorClass: classifyPerformanceError(error),
  };
}
