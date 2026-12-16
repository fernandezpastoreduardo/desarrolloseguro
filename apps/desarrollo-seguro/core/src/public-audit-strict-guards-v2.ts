import { isCanonicalPublicAuditHostname } from "./hostname-policy.js";

/** Guardas estrictos compartidos por los parsers de hechos V2. Son puros y no lanzan excepciones. */

export function isRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}

export function hasExactKeys(input: unknown, expected: readonly string[]): input is Record<string, unknown> {
  if (!isRecord(input)) return false;
  const actual = Reflect.ownKeys(input);
  return actual.length === expected.length && actual.every((key) => typeof key === "string" && expected.includes(key));
}

export function isOneOf<const Values extends readonly unknown[]>(values: Values, input: unknown): input is Values[number] {
  return values.includes(input);
}

export function isCanonicalHostname(input: unknown): input is string {
  return isCanonicalPublicAuditHostname(input);
}

export function isCanonicalUtc(input: unknown): input is string {
  if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(input)) return false;
  const timestamp = Date.parse(input);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === input;
}

export function isIntegerInRange(input: unknown, minimum: number, maximum: number): input is number {
  return Number.isSafeInteger(input) && (input as number) >= minimum && (input as number) <= maximum;
}

export function isNullableIntegerInRange(input: unknown, minimum: number, maximum: number): input is number | null {
  return input === null || isIntegerInRange(input, minimum, maximum);
}
