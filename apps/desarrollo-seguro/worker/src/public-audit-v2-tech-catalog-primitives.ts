/**
 * Comprobaciones primitivas del catálogo de tecnologías (pieza B). Funciones puras que devuelven el valor validado
 * o un error con ruta y código, sin copiar el valor rechazado. Cualquier campo que no cumpla su regla es un error.
 */
import type { TechCatalogValidationError } from "./public-audit-v2-tech-catalog-types.js";

export type CheckResult<T> = { ok: true; value: T } | { ok: false; errors: TechCatalogValidationError[] };

export const ok = <T>(value: T): CheckResult<T> => ({ ok: true, value });
export const fail = <T>(path: string, code: TechCatalogValidationError["code"]): CheckResult<T> => ({
  ok: false,
  errors: [{ path, code }],
});

const PROVIDER_ID = /^[a-z0-9][a-z0-9-]{1,62}$/;
const HOSTNAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const PATH_PREFIX = /^\/[a-z0-9._~/-]{1,200}$/;
const COOKIE_EXACT = /^[A-Za-z0-9_.-]{1,128}$/;
const COOKIE_PREFIX = /^[A-Za-z0-9_.-]{4,120}$/;
const RULE_VERSION = /^[a-z0-9-]+-v\d{1,4}$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_LIST_ITEMS = 10;

export function checkRecord(path: string, value: unknown): CheckResult<Record<string, unknown>> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return fail(path, "invalid_type");
  }
  return ok(value as Record<string, unknown>);
}

/** Rechaza campos no previstos en el esquema. Un campo extra puede ser un error de datos, así que falla cerrado. */
export function checkKnownFields(
  path: string,
  record: Record<string, unknown>,
  allowed: readonly string[],
): TechCatalogValidationError[] {
  return Object.keys(record)
    .filter((key) => !allowed.includes(key))
    .map((key) => ({ path: `${path}.${key}`, code: "unknown_field" as const }));
}

export function checkString(
  path: string,
  value: unknown,
  limits: { min: number; max: number; pattern?: RegExp },
): CheckResult<string> {
  if (value === undefined) return fail(path, "missing_field");
  if (typeof value !== "string") return fail(path, "invalid_type");
  const trimmed = value.trim();
  if (trimmed !== value) return fail(path, "invalid_value");
  if (value.length < limits.min || value.length > limits.max) return fail(path, "invalid_value");
  if (limits.pattern && !limits.pattern.test(value)) return fail(path, "invalid_value");
  return ok(value);
}

export function checkEnum<T extends string>(
  path: string,
  value: unknown,
  allowed: readonly T[],
): CheckResult<T> {
  if (value === undefined) return fail(path, "missing_field");
  if (typeof value !== "string") return fail(path, "invalid_type");
  return (allowed as readonly string[]).includes(value) ? ok(value as T) : fail(path, "invalid_value");
}

export function checkProviderId(path: string, value: unknown): CheckResult<string> {
  return checkString(path, value, { min: 2, max: 63, pattern: PROVIDER_ID });
}

export function checkHostname(path: string, value: unknown): CheckResult<string> {
  return checkString(path, value, { min: 4, max: 253, pattern: HOSTNAME });
}

export function checkPathPrefix(path: string, value: unknown): CheckResult<string> {
  const checked = checkString(path, value, { min: 2, max: 201, pattern: PATH_PREFIX });
  if (!checked.ok) return checked;
  // Una barra final no tiene sentido como prefijo por segmentos; sería una coincidencia accidental.
  return checked.value.endsWith("/") ? fail(path, "invalid_value") : checked;
}

/**
 * Nombre exacto (`_ga`) o patrón de prefijo (`_ga_*`). Un patrón debe tener un prefijo de al menos cuatro caracteres
 * con letras: `*`, `_*` o `ab*` son genéricos y se rechazan.
 */
export function checkCookieOrKeyName(path: string, value: unknown): CheckResult<string> {
  if (typeof value !== "string") return value === undefined ? fail(path, "missing_field") : fail(path, "invalid_type");
  if (value.endsWith("*")) {
    const prefix = value.slice(0, -1);
    if (!COOKIE_PREFIX.test(prefix) || !/[A-Za-z]/.test(prefix)) return fail(path, "invalid_value");
    return ok(value);
  }
  return checkString(path, value, { min: 1, max: 128, pattern: COOKIE_EXACT });
}

/** Fecha ISO YYYY-MM-DD que existe en el calendario (rechaza 2026-02-30). */
export function checkIsoDate(path: string, value: unknown): CheckResult<string> {
  const checked = checkString(path, value, { min: 10, max: 10 });
  if (!checked.ok) return checked;
  const match = ISO_DATE.exec(checked.value);
  if (!match) return fail(path, "invalid_value");
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const exists = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return exists ? ok(checked.value) : fail(path, "invalid_value");
}

/** URL https sin credenciales, con host explícito y longitud acotada. */
export function checkHttpsUrl(path: string, value: unknown): CheckResult<string> {
  const checked = checkString(path, value, { min: 12, max: 500 });
  if (!checked.ok) return checked;
  try {
    const url = new URL(checked.value);
    const valid = url.protocol === "https:" && url.hostname.length > 0 && url.username === "" && url.password === "";
    return valid ? ok(checked.value) : fail(path, "invalid_value");
  } catch {
    return fail(path, "invalid_value");
  }
}

export function checkList<T>(
  path: string,
  value: unknown,
  limits: { min: number; max: number },
  item: (itemPath: string, itemValue: unknown) => CheckResult<T>,
): CheckResult<T[]> {
  if (value === undefined) return fail(path, "missing_field");
  if (!Array.isArray(value)) return fail(path, "invalid_type");
  if (value.length < limits.min) return fail(path, "invalid_value");
  if (value.length > Math.min(limits.max, MAX_LIST_ITEMS)) return fail(path, "too_many_items");
  const errors: TechCatalogValidationError[] = [];
  const items: T[] = [];
  value.forEach((entry, index) => {
    const checked = item(`${path}[${index}]`, entry);
    if (checked.ok) items.push(checked.value);
    else errors.push(...checked.errors);
  });
  return errors.length > 0 ? { ok: false, errors } : ok(items);
}

export function checkRuleVersion(path: string, value: unknown): CheckResult<string> {
  return checkString(path, value, { min: 4, max: 40, pattern: RULE_VERSION });
}

export function checkText(path: string, value: unknown, limits: { min: number; max: number }): CheckResult<string> {
  return checkString(path, value, limits);
}

export function checkTcfVendorId(path: string, value: unknown): CheckResult<number | null> {
  if (value === undefined) return fail(path, "missing_field");
  if (value === null) return ok(null);
  if (typeof value !== "number") return fail(path, "invalid_type");
  return Number.isInteger(value) && value >= 1 && value <= 100000 ? ok(value) : fail(path, "invalid_value");
}

export function checkTcfPurposeId(path: string, value: unknown): CheckResult<number> {
  if (typeof value !== "number") return fail(path, "invalid_type");
  return Number.isInteger(value) && value >= 1 && value <= 10 ? ok(value) : fail(path, "invalid_value");
}
