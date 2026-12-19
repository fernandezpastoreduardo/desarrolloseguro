/** Radio y perímetro del anillo en su viewBox de 84x84 (lámina UI-0). */
export const RING_RADIUS = 32;
export const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** Devuelve la nota entera 0-100 o `null` si el valor no es una nota válida (no se inventa una nota). */
export function normalizeScore(score: number | null): number | null {
  if (score === null || !Number.isFinite(score) || score < 0 || score > 100) return null;
  return Math.round(score);
}

/** Longitud de trazo que queda sin pintar para que el arco cubra `score` puntos de 100. */
export function ringDashOffset(score: number): number {
  return Number((RING_CIRCUMFERENCE * (1 - score / 100)).toFixed(2));
}
