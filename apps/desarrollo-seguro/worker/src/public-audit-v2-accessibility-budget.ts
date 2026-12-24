import {
  PERFORMANCE_BUDGET_DEFAULT_PROFILE_MAX_REQUESTS,
  PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES,
  PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_REQUESTS,
} from "./public-audit-v2-performance-budget-limits.js";

/**
 * Presupuesto propio de la medición de accesibilidad (ACC1, decisión de cableado). Es independiente del de la
 * observación y del de rendimiento: sus cargas no deben quitar tiempo al análisis.
 *
 * - `ACCESSIBILITY_STAGE_TIMEOUT_MS`: tiempo total de la etapa en el ejecutor. Si se agota, los dos perfiles quedan
 *   «No evaluada» (`not_measured_failed`) y el análisis sigue.
 * - `ACCESSIBILITY_LOAD_TIMEOUT_MS`: tiempo de navegación de cada carga. Seis cargas como máximo, así que el peor caso
 *   del conjunto cabe en el tiempo total.
 * - `ACCESSIBILITY_LOAD_MAX_REQUESTS`: cupo de peticiones de cada carga en la puerta de peticiones.
 */
export const ACCESSIBILITY_STAGE_TIMEOUT_MS = 90_000;
export const ACCESSIBILITY_LOAD_TIMEOUT_MS = 15_000;
export const ACCESSIBILITY_LOAD_MAX_REQUESTS = PERFORMANCE_BUDGET_DEFAULT_PROFILE_MAX_REQUESTS;

/** Presupuesto que la entrada `accessibility` debe traer. Los bytes y peticiones son los de la etapa de rendimiento. */
export const ACCESSIBILITY_STAGE_BUDGET = Object.freeze({
  timeoutMs: ACCESSIBILITY_STAGE_TIMEOUT_MS,
  maxRequests: PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_REQUESTS,
  maxReceivedBytes: PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES,
});
