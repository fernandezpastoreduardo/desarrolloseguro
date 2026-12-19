import type { PublicAuditV2LongTaskEntryInput } from "./public-audit-v2-performance-metrics-types.js";
import { isFiniteNonNegative } from "./public-audit-v2-performance-metrics-validation.js";

/** Umbral de tarea larga (ms): cada milisegundo por encima de 50 cuenta como bloqueo. */
export const TBT_LONG_TASK_THRESHOLD_MS = 50;

/**
 * TBT: suma de (duración − 50 ms) de cada tarea larga, recortada a [FCP, cierre de la ventana].
 * Aproximación propia (decisión del usuario, 2026-12-19): la API del navegador no expone TTI, así que la ventana
 * termina al cierre de la ventana de 5 s tras `load` en lugar de en la búsqueda del TTI de Lighthouse.
 * Sin FCP (medido dentro de la ventana) el TBT no se calcula y da `null`. Sin tareas largas da 0 (medido).
 * Una tarea malformada (instante o duración no válidos) da `null`.
 */
export function computeTotalBlockingTimeMs(
  longTasks: readonly PublicAuditV2LongTaskEntryInput[],
  fcpMs: number | null,
  windowEndMs: number,
): number | null {
  if (fcpMs === null || !isFiniteNonNegative(fcpMs) || fcpMs > windowEndMs) return null;
  if (!Array.isArray(longTasks)) return null;
  const wellFormed = longTasks.every((task) =>
    isFiniteNonNegative(task?.startTime) && isFiniteNonNegative(task.duration));
  if (!wellFormed) return null;

  return longTasks.reduce((total, task) => {
    const startMs = Math.max(task.startTime, fcpMs);
    const endMs = Math.min(task.startTime + task.duration, windowEndMs);
    const overlapMs = endMs - startMs;
    return overlapMs > TBT_LONG_TASK_THRESHOLD_MS ? total + overlapMs - TBT_LONG_TASK_THRESHOLD_MS : total;
  }, 0);
}
