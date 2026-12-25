/** Clave del contenido de una evidencia sin su referencia ni su instante: identifica la misma observación en otra rama. */
export function evidenceContentKey(row: object): string {
  const content: Record<string, unknown> = { ...row };
  delete content.evidenceRef;
  delete content.observedAt;
  return JSON.stringify(content);
}
