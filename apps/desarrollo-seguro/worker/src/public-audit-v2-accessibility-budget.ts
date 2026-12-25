import { PRIVACY_BROWSER_BUDGET } from "@desarrolloseguro/core";

/**
 * Presupuesto de la medición de accesibilidad. Regla (decisión 3 del 2026-12-19): ningún perfil queda «No evaluada» por
 * presupuesto. Para cumplirla sin pasar de los topes de V1, cada carga tiene su propio cupo, igual a una fracción de las
 * seis cargas posibles (dos perfiles por tres cargas): una carga nunca consume el cupo de otra, y al agotar el suyo se
 * deja de cargar y se mide lo que hay.
 */
export const ACCESSIBILITY_MAX_LOADS = 6;

/** Tiempo total de la ejecución en el ejecutor. */
export const ACCESSIBILITY_STAGE_TIMEOUT_MS = 110_000;
/** Plazo de cada carga: hasta `DOMContentLoaded` es obligatorio; `load` se espera con lo que sobre. */
export const ACCESSIBILITY_LOAD_TIMEOUT_MS = 15_000;
export const ACCESSIBILITY_LOAD_MAX_REQUESTS = Math.floor(PRIVACY_BROWSER_BUDGET.requests / ACCESSIBILITY_MAX_LOADS);
/** 9 MiB por carga: deja margen hasta el tope del proxy para las respuestas en vuelo al detener la carga. */
export const ACCESSIBILITY_LOAD_MAX_RECEIVED_BYTES = 9 * 1024 * 1024;
/** Plazo del worker para la llamada completa (contenedores, etapa y limpieza). Menor que la vigilancia de parada (300 s). */
export const ACCESSIBILITY_CALL_TIMEOUT_MS = 270_000;

/** Presupuesto que la entrada `accessibility` debe traer: los topes de V1, con menos tiempo. */
export const ACCESSIBILITY_STAGE_BUDGET = Object.freeze({
  timeoutMs: ACCESSIBILITY_STAGE_TIMEOUT_MS,
  maxRequests: PRIVACY_BROWSER_BUDGET.requests,
  maxReceivedBytes: PRIVACY_BROWSER_BUDGET.receivedBytes,
});
