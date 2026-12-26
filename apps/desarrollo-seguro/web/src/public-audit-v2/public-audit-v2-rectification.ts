/** Marcas que la API añade a un informe rectificado. No forman parte del contrato del informe publicado. */
export type PublicAuditV2Rectification = {
  reviewedAt: string;
  element:
    | { kind: "finding" | "finding_classification"; findingCode: string }
    | { kind: "score" }
    | null;
  siteChange: boolean;
};

/** Un elemento solo puede señalar un hallazgo presente en el informe (`findingCodes`; `null` en el resumen, sin hallazgos). */
export function parsePublicAuditV2Rectifications(
  input: unknown,
  findingCodes: ReadonlySet<string> | null,
): PublicAuditV2Rectification[] {
  if (!Array.isArray(input) || input.length === 0) invalid();
  return input.map((mark) => {
    if (!hasExactKeys(mark, ["reviewedAt", "element", "siteChange"])) invalid();
    const { siteChange } = mark;
    if (typeof siteChange !== "boolean") invalid();
    const element = parseElement(mark.element, findingCodes);
    if (siteChange && element !== null) invalid();
    return { reviewedAt: parseDate(mark.reviewedAt), element, siteChange };
  });
}

function parseDate(input: unknown): string {
  if (typeof input !== "string") invalid();
  const timestamp = Date.parse(input);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== input) invalid();
  return input;
}

function parseElement(input: unknown, findingCodes: ReadonlySet<string> | null): PublicAuditV2Rectification["element"] {
  if (input === null) return null;
  if (hasExactKeys(input, ["kind"]) && input.kind === "score") return { kind: "score" };
  if (!hasExactKeys(input, ["kind", "findingCode"])) invalid();
  const { kind, findingCode } = input;
  if (kind !== "finding" && kind !== "finding_classification") invalid();
  if (typeof findingCode !== "string" || findingCodes !== null && !findingCodes.has(findingCode)) invalid();
  return { kind, findingCode };
}

function hasExactKeys(input: unknown, keys: readonly string[]): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input) &&
    Object.keys(input).length === keys.length && keys.every((key) => Object.hasOwn(input, key));
}

function invalid(): never {
  throw new Error("public_audit_v2_rectification_invalid");
}
