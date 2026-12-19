import type { PublicAuditPerformanceMetricRangeV1 } from "./public-audit-performance-measurement-limits-v1.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export function isPerformanceUuid(input: unknown): input is string {
  return typeof input === "string" && UUID.test(input);
}

/** Fecha UTC canónica (`toISOString`), sin zona local ni formatos alternativos. */
export function isPerformanceCanonicalUtc(input: unknown): input is string {
  if (typeof input !== "string") return false;
  const value = Date.parse(input);
  return Number.isFinite(value) && new Date(value).toISOString() === input;
}

/** Número finito dentro del rango; rechaza NaN, Infinity y, si procede, valores no enteros. */
export function isPerformanceMetricValue(input: unknown, range: PublicAuditPerformanceMetricRangeV1): input is number {
  if (typeof input !== "number" || !Number.isFinite(input)) return false;
  if (range.integer && !Number.isInteger(input)) return false;
  return input >= range.minimum && input <= range.maximum;
}

export function isPerformancePlainRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}

/** Exige exactamente las claves indicadas: faltantes y extra se rechazan. */
export function hasPerformanceExactKeys(input: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Reflect.ownKeys(input);
  return actual.length === keys.length &&
    keys.every((key) => Object.hasOwn(input, key)) &&
    actual.every((key) => typeof key === "string" && keys.includes(key));
}
