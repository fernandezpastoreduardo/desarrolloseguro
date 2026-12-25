/**
 * Penalización con filas de evidencia compartidas (PL1, dictamen 34 y decisión del desarrollador de 2026-12-24).
 *
 * Un «hecho» es un conjunto de filas de evidencia. Grupos con el mismo conjunto describen el mismo hecho: penalizan una
 * sola vez, con la mayor penalización de ellos (dictamen 37, punto 1: mismas cookies, una penalización). Grupos con
 * filas distintas, aunque se solapen, no se funden: cada uno conserva su penalización. La unión no es transitiva
 * (SEC4W, REV2 F3): A-B y B-C no funden A con C.
 * Grupos sin filas no se funden entre sí. Solo se usa en la rúbrica V3 y en las dimensiones V3. La V2 no cambia.
 */
export type SharedEvidencePenaltyItemV1 = {
  readonly evidenceRefs: readonly string[];
  readonly penalty: number;
};

export function sumPenaltiesOnSharedEvidenceV1(items: readonly SharedEvidencePenaltyItemV1[]): number {
  const maxByFact = new Map<string, number>();
  items.forEach((item, index) => {
    const refs = [...new Set(item.evidenceRefs)].sort();
    // Sin filas no hay hecho compartido: cada grupo sin filas cuenta por separado.
    const key = refs.length === 0 ? `#${index}` : refs.join("\u0000");
    maxByFact.set(key, Math.max(maxByFact.get(key) ?? 0, item.penalty));
  });
  let total = 0;
  for (const value of maxByFact.values()) total += value;
  return total;
}
