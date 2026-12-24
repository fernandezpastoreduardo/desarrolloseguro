/** Marca que la API añade a un informe rectificado. No forma parte del contrato del informe publicado. */
export type PublicAuditV2Rectification = { annotatedAt: string };

export function parsePublicAuditV2Rectification(input: unknown): PublicAuditV2Rectification {
  if (typeof input !== "object" || input === null || Array.isArray(input) || Object.keys(input).join() !== "annotatedAt") {
    invalid();
  }
  const { annotatedAt } = input as { annotatedAt: unknown };
  if (typeof annotatedAt !== "string") invalid();
  const timestamp = Date.parse(annotatedAt);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== annotatedAt) invalid();
  return { annotatedAt };
}

function invalid(): never {
  throw new Error("public_audit_v2_rectification_invalid");
}
