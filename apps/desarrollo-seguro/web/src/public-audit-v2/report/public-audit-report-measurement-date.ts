/**
 * Fecha de observación de un conjunto de filas medidas: la más temprana de las referenciadas.
 * Devuelve null si ninguna fila citada tiene `observedAt` válido; nunca inventa una fecha por defecto.
 */
export function measurementObservedAt(
  evidence: readonly { evidenceRef: string }[] | undefined,
  evidenceRefs: readonly string[],
): string | null {
  const wanted = new Set(evidenceRefs);
  const instants = (evidence ?? [])
    .filter((row) => wanted.has(row.evidenceRef))
    .map((row) => ("observedAt" in row && typeof row.observedAt === "string" ? row.observedAt : null))
    .filter((value): value is string => value !== null && Number.isFinite(Date.parse(value)));
  if (instants.length === 0) return null;
  return instants.reduce<string>((earliest, current) => (Date.parse(current) < Date.parse(earliest) ? current : earliest), instants[0]);
}
