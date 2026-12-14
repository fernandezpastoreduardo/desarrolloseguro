export type PublicAuditSensitiveContentClassificationV1 =
  | "sensitive_pattern_detected"
  | "no_detected_sensitive_pattern";

const SENSITIVE_PATTERNS = [
  /\b(?:authorization\s*[:=]\s*bearer\s+|bearer\s+)[a-z0-9._~+/-]{12,}/iu,
  /\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|secret|session[_-]?id|csrf[_-]?token)\b[^<>\r\n]{0,128}\bvalue\s*=\s*["'][^"']{6,}["']/iu,
  /\beyJ[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}\.[a-z0-9_-]{8,}\b/iu,
  /(?<![\p{L}\p{N}])[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z]{2,})+/iu,
  /(?<!\d)(?:\+?\d[\s().-]?){8,14}\d(?!\d)/u,
  /\b\d{7,8}[ -]?[A-HJ-NP-TV-Z]\b/iu,
  /\b[XYZ]\d{7}[A-Z]\b/iu,
  /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]){11,30}\b/iu,
];

const CREDENTIAL_KEYS = /\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|secret|session[_-]?id|csrf[_-]?token)\b/giu;

/** Detects common credential and personal-data patterns; a clean result is not proof of absence. */
export function classifyPublicAuditSensitiveContentV1(text: string): PublicAuditSensitiveContentClassificationV1 {
  const detected = SENSITIVE_PATTERNS.some((pattern) => pattern.test(text)) ||
    containsCredentialAssignment(text) || containsUrlWithParameters(text);
  return detected ? "sensitive_pattern_detected" : "no_detected_sensitive_pattern";
}

function containsCredentialAssignment(text: string): boolean {
  for (const match of text.matchAll(CREDENTIAL_KEYS)) {
    let cursor = (match.index ?? 0) + match[0].length;
    cursor = skipWhitespace(text, cursor);
    if (text[cursor] === "\"" || text[cursor] === "'") cursor += 1;
    cursor = skipWhitespace(text, cursor);
    if (text[cursor] !== ":" && text[cursor] !== "=") continue;
    cursor = skipWhitespace(text, cursor + 1);
    if (text[cursor] === "\"" || text[cursor] === "'") cursor += 1;
    const valueStart = cursor;
    while (cursor < text.length && cursor - valueStart < 6 && !/[\s"'<>]/u.test(text[cursor] ?? "")) {
      cursor += 1;
    }
    if (cursor - valueStart === 6) return true;
  }
  return false;
}

function skipWhitespace(text: string, start: number): number {
  let cursor = start;
  while (cursor < text.length && /\s/u.test(text[cursor] ?? "")) cursor += 1;
  return cursor;
}

function containsUrlWithParameters(text: string): boolean {
  let cursor = 0;
  while (cursor < text.length) {
    const httpIndex = text.indexOf("http://", cursor);
    const httpsIndex = text.indexOf("https://", cursor);
    const start = httpIndex < 0 ? httpsIndex : httpsIndex < 0 ? httpIndex : Math.min(httpIndex, httpsIndex);
    if (start < 0) return false;
    let end = start;
    while (end < text.length && !/[\s"'<>]/u.test(text[end] ?? "")) end += 1;
    const url = text.slice(start, end);
    if (url.includes("?") || url.includes("#")) return true;
    cursor = Math.max(end, start + 7);
  }
  return false;
}
