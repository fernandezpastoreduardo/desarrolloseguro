import { createHash } from "node:crypto";

/**
 * Huella de un informe publicado: SHA-256 de su serialización canónica `ds-canonical-json-v1`.
 * Spec: agentic-guidelines/desarrollo-seguro/public-audit-report-retention-v1.md. La misma regla está en SQL
 * (`ds_canonical_json_v1`, migración 103); las dos se prueban con el mismo vector.
 */
export function publicAuditReportSha256V1(document: unknown): string {
  return createHash("sha256").update(canonicalJsonV1(document), "utf8").digest("hex");
}

export function canonicalJsonV1(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value)) return plainDecimal(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJsonV1).join(",")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) => Buffer.compare(Buffer.from(left), Buffer.from(right)));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJsonV1(item)}`).join(",")}}`;
  }
  throw new Error("public_audit_report_canonical_value_invalid");
}

/** Decimal sin exponente: `String` solo lo usa fuera de [1e-6, 1e21). */
function plainDecimal(value: number): string {
  const text = String(value);
  const match = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/u.exec(text);
  if (match === null) return text;
  const [, sign = "", first = "", rest = "", exponent = ""] = match;
  const digits = first + rest;
  const point = 1 + Number(exponent);
  return point <= 0 ? `${sign}0.${"0".repeat(-point)}${digits}` : `${sign}${digits}${"0".repeat(point - digits.length)}`;
}
