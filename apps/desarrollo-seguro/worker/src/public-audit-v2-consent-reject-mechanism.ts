/**
 * Agrupación de candidatos de rechazo por «mecanismo de consentimiento» (contenedor, diálogo u origen distinto).
 * Función pura. Los candidatos sin clave de mecanismo forman un único grupo, lo que conserva el comportamiento de un solo
 * mecanismo. El orden de los grupos y de los candidatos dentro de cada grupo es el de entrada (orden DOM).
 */

export type PublicAuditV2RejectMechanismCandidate = {
  nodeIndex: number;
  /** Clave del contenedor, diálogo u origen. `null`, `undefined` o cadena vacía significan «sin clave». */
  mechanismKey?: string | null;
};

export function groupPublicAuditV2RejectCandidatesByMechanism<T extends PublicAuditV2RejectMechanismCandidate>(
  candidates: ReadonlyArray<T>,
): ReadonlyArray<ReadonlyArray<T>> {
  const groups = new Map<string, T[]>();
  for (const candidate of candidates) {
    const key = candidate.mechanismKey ?? "";
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [candidate]);
    else group.push(candidate);
  }
  return [...groups.values()];
}
