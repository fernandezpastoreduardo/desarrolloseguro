/**
 * Tipos del presupuesto de la etapa de rendimiento V2 (tarea 4 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-performance-lab.md, P6). Módulo puro: sin navegador, sin reloj
 * global y sin efectos secundarios. Es independiente del presupuesto de las pruebas auxiliares de cookies.
 */

/** Perfiles de la etapa. Cada uno tiene su propio cupo y su propio tiempo límite. */
export const PERFORMANCE_BUDGET_PROFILES = ["mobile", "desktop"] as const;

export type PerformanceBudgetProfile = (typeof PERFORMANCE_BUDGET_PROFILES)[number];

/**
 * Cupo que se ha agotado. `requests`, `receivedBytes` y `time` son del perfil; `stage_requests` y `stage_bytes` son
 * del agregado de la etapa, compartido por todos los perfiles.
 */
export type PerformanceBudgetDimension = "requests" | "receivedBytes" | "time" | "stage_requests" | "stage_bytes";

/** Cupos configurables. Ver los valores por defecto de P6 en `public-audit-v2-performance-budget-limits.ts`. */
export interface PerformanceBudgetLimits {
  /** Peticiones admitidas por perfil. */
  readonly profileMaxRequests: number;
  /** Bytes recibidos (cabeceras y cuerpo) admitidos por perfil. */
  readonly profileMaxReceivedBytes: number;
  /** Tiempo límite del perfil de escritorio, desde su inicio. */
  readonly profileMaxElapsedMs: number;
  /**
   * Tiempo límite del perfil móvil, desde su inicio. Mayor que el de escritorio porque la red limitada a 1,6 Mbps
   * convierte el peso de la página en tiempo de carga (12 MB tardan unos 62 s solo en descargarse).
   */
  readonly mobileMaxElapsedMs: number;
  /** Peticiones admitidas para el agregado de la etapa (todos los perfiles juntos). */
  readonly stageMaxRequests: number;
  /** Bytes recibidos admitidos para el agregado de la etapa. */
  readonly stageMaxReceivedBytes: number;
}

/** Consumo registrado de un perfil o de la etapa. Los valores son los admitidos, nunca superan el cupo. */
export interface PerformanceBudgetUsage {
  readonly requests: number;
  readonly receivedBytes: number;
}

/** Consumo de un perfil, con el último tiempo observado desde su inicio (0 si no se ha observado ninguno). */
export interface PerformanceProfileUsage extends PerformanceBudgetUsage {
  readonly elapsedMs: number;
}

/**
 * Resultado de evaluar un perfil. `exceeded` es `true` si algún cupo se ha agotado; `exceededDimension` indica el
 * primero que se agotó (y es `null` si no hay exceso).
 */
export interface PerformanceBudgetEvaluation {
  readonly profile: PerformanceBudgetProfile;
  readonly exceeded: boolean;
  readonly exceededDimension: PerformanceBudgetDimension | null;
  readonly usage: PerformanceProfileUsage;
}

/**
 * Estado de presupuesto de un perfil: `not_measured_budget` si se ha excedido (contrato de P5) y `within_budget`
 * en el resto de casos. Los fallos de medición no entran aquí; corresponden a `not_measured_failed`.
 */
export type PerformanceBudgetStatus = "within_budget" | "not_measured_budget";

export type PerformanceBudgetInputErrorCode =
  | "invalid_limit"
  | "invalid_profile"
  | "profile_already_open"
  | "invalid_amount"
  | "invalid_time"
  | "time_went_backwards";

/**
 * Error de entrada del presupuesto. Se lanza ante valores no válidos (fail-closed): nunca se sustituyen por valores
 * por defecto ni se cuentan en silencio.
 */
export class PublicAuditV2PerformanceBudgetInputError extends Error {
  readonly code: PerformanceBudgetInputErrorCode;

  constructor(code: PerformanceBudgetInputErrorCode, message: string) {
    super(message);
    this.name = "PublicAuditV2PerformanceBudgetInputError";
    this.code = code;
  }
}
