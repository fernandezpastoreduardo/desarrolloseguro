/**
 * Penalización con filas de evidencia compartidas (PL1, dictamen 34 y decisión del desarrollador de 2026-12-24).
 *
 * Grupos que comparten al menos una fila de evidencia forman un bloque. Un bloque penaliza una sola vez, con la mayor
 * penalización de sus miembros. Un grupo con filas propias, sin solape, conserva su penalización.
 * Solo se usa en la rúbrica V3 y en las dimensiones V3. La V2 no cambia: los informes publicados con ella se leen igual.
 */
export type SharedEvidencePenaltyItemV1 = {
  readonly evidenceRefs: readonly string[];
  readonly penalty: number;
};

export function sumPenaltiesOnSharedEvidenceV1(items: readonly SharedEvidencePenaltyItemV1[]): number {
  const parent = items.map((_, index) => index);
  const find = (index: number): number => {
    const current = parent[index];
    if (current === undefined) throw new Error("public_audit_shared_evidence_penalty_invalid");
    if (current === index) return index;
    const root = find(current);
    parent[index] = root;
    return root;
  };
  const owner = new Map<string, number>();
  items.forEach((item, index) => {
    for (const ref of item.evidenceRefs) {
      const previous = owner.get(ref);
      if (previous === undefined) {
        owner.set(ref, index);
      } else {
        parent[find(index)] = find(previous);
      }
    }
  });
  const maxByBlock = new Map<number, number>();
  items.forEach((item, index) => {
    const block = find(index);
    maxByBlock.set(block, Math.max(maxByBlock.get(block) ?? 0, item.penalty));
  });
  let total = 0;
  for (const value of maxByBlock.values()) total += value;
  return total;
}
