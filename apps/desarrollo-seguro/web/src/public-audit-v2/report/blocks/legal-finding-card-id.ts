/** Id del título de la tarjeta de un incumplimiento legal acreditado; también es el destino del enlace del tope. */
export function legalFindingCardId(findingId: string): string {
  return `legal-finding-${findingId}`;
}
