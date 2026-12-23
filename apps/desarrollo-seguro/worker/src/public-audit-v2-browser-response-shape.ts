/**
 * Forma de una respuesta del coordinador que no es JSON válido (spec `public-audit-v2-coordinator-response-diagnostic.md`).
 * Solo contiene números: bytes, líneas, posición y código del primer carácter inválido. Nunca copia contenido.
 */
export type PublicAuditV2ResponseShape = {
  bytes: number;
  lines: number;
  nonJsonLines: number;
  firstInvalidPosition: number | null;
  firstInvalidCharCode: number | null;
  empty: boolean;
};

const SHAPE_KEYS = ["bytes", "lines", "nonJsonLines", "firstInvalidPosition", "firstInvalidCharCode", "empty"] as const;
const POSITION_PATTERN = /at position (\d+)/u;

/** Describe un texto final de respuesta sin incluir ninguno de sus caracteres. */
export function describeNonJsonResponse(text: string): PublicAuditV2ResponseShape {
  const bytes = Buffer.byteLength(text, "utf8");
  if (text.length === 0) {
    return { bytes, lines: 0, nonJsonLines: 0, firstInvalidPosition: null, firstInvalidCharCode: null, empty: true };
  }
  let lines = 0;
  let nonJsonLines = 0;
  let firstInvalidPosition: number | null = null;
  let firstInvalidCharCode: number | null = null;
  let lineStart = 0;
  for (const line of text.split("\n")) {
    if (line.length > 0) {
      lines += 1;
      const failure = parseFailureOf(line);
      if (failure !== null) {
        nonJsonLines += 1;
        if (firstInvalidPosition === null && failure.position !== null) {
          firstInvalidPosition = lineStart + failure.position;
          firstInvalidCharCode = line.charCodeAt(failure.position);
        }
      }
    }
    lineStart += line.length + 1;
  }
  return { bytes, lines, nonJsonLines, firstInvalidPosition, firstInvalidCharCode, empty: false };
}

/** Un valor es forma válida si tiene exactamente sus claves y enteros no negativos (o `null` donde se admite). */
export function isPublicAuditV2ResponseShape(value: unknown): value is PublicAuditV2ResponseShape {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length !== SHAPE_KEYS.length || !SHAPE_KEYS.every((key) => Object.hasOwn(record, key))) return false;
  const count = (input: unknown): boolean => Number.isSafeInteger(input) && (input as number) >= 0;
  const nullableCount = (input: unknown): boolean => input === null || count(input);
  return count(record.bytes) && count(record.lines) && count(record.nonJsonLines) &&
    nullableCount(record.firstInvalidPosition) && nullableCount(record.firstInvalidCharCode) &&
    typeof record.empty === "boolean";
}

/** `null` si la línea es JSON válido; si no, la posición que informa el motor (o `null`). */
function parseFailureOf(line: string): { position: number | null } | null {
  try {
    JSON.parse(line);
    return null;
  } catch (error) {
    const match = POSITION_PATTERN.exec(error instanceof Error ? error.message : "");
    return { position: match === null ? null : Number(match[1]) };
  }
}
