// Calendario del sondeo (puro): espera creciente mientras nada cambia y presupuesto total de espera.
export const DEFAULT_INITIAL_DELAY_MS = 5_000;
export const MAX_ACCUMULATED_WAIT_MS = 10 * 60_000;
const GROWTH = 1.5;
/** Tope relativo a la espera inicial: 5 s → 20 s. */
const MAX_DELAY_FACTOR = 4;

/** `unchanged` = respuestas seguidas sin cambios; las dos primeras (0 y 1) usan la espera inicial. */
export function pollDelayMs(unchanged: number, initialMs: number = DEFAULT_INITIAL_DELAY_MS): number {
  return initialMs * Math.min(GROWTH ** Math.max(0, unchanged - 1), MAX_DELAY_FACTOR);
}

export function fitsWaitBudget(waitedMs: number, delayMs: number): boolean {
  return waitedMs + delayMs <= MAX_ACCUMULATED_WAIT_MS;
}
