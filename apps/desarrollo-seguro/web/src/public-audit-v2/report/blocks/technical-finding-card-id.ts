/** Id del título de la tarjeta de un hecho técnico acreditado; también es el destino del enlace del tope. */
export function technicalFindingCardId(findingId: string): string {
  return `technical-finding-${findingId}`;
}
