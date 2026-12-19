/**
 * Ordenación de los controles de rechazo. La lista se fija una sola vez: orden ascendente por posición en el árbol de
 * accesibilidad (orden del DOM), copia congelada. Función pura.
 */

export type PublicAuditV2RejectOrderable = { nodeIndex: number };

export function orderPublicAuditV2RejectControls<T extends PublicAuditV2RejectOrderable>(
  controls: ReadonlyArray<T>,
): ReadonlyArray<T> {
  return Object.freeze([...controls].sort((left, right) => left.nodeIndex - right.nodeIndex));
}
