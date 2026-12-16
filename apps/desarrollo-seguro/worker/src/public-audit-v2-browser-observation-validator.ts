import {
  MAX_COOKIES,
  MAX_STORAGE_KEYS,
  MAX_THIRD_PARTY_REQUESTS,
  PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES,
} from "./public-audit-v2-browser-observation-types.js";

/**
 * Códigos cerrados de incumplimiento del resultado de observación. Nunca contienen valores observados:
 * solo indican qué regla de forma falló, para que el diagnóstico sea suficiente y seguro.
 */
export const OBSERVATION_ISSUE_CODES = [
  "observation_shape_invalid",
  "observation_status_invalid",
  "observation_failure_code_invalid",
  "observation_failure_code_inconsistent",
  "observation_failed_lists_not_empty",
  "observation_hostname_invalid",
  "observation_observed_at_invalid",
  "observation_discarded_entries_invalid",
  "cookies_limit_exceeded",
  "cookies_entry_invalid",
  "web_storage_limit_exceeded",
  "web_storage_entry_invalid",
  "third_party_requests_limit_exceeded",
  "third_party_requests_entry_invalid",
] as const;

export type ObservationIssueCode = (typeof OBSERVATION_ISSUE_CODES)[number];

const OBSERVATION_KEYS = [
  "status", "failureCode", "requestedHostname", "observedAt", "cookies", "webStorage", "thirdPartyRequests", "discardedEntries",
] as const;
const COOKIE_KEYS = ["name", "domain", "secure", "httpOnly", "sameSite", "session", "setBy"] as const;
const STORAGE_KEYS = ["storageKind", "keyName", "hostname"] as const;
const THIRD_PARTY_KEYS = ["hostname", "resourceType", "statusCode", "outcome", "hasIdentifierParam"] as const;

const SAME_SITE_VALUES: readonly unknown[] = ["strict", "lax", "none", "unspecified"];
const STORAGE_KIND_VALUES: readonly unknown[] = ["local_storage", "session_storage", "indexed_db"];
const OUTCOME_VALUES: readonly unknown[] = ["completed", "failed", "blocked", "pending"];

/** Nombre DNS en minúsculas, sin punto final ni IP literal; el dominio público se valida después en el flujo. */
const HOSTNAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/u;
/** Nombres de cookies y claves de almacenamiento: texto acotado sin caracteres de control. Nunca se persisten valores. */
const NAME_PATTERN = /^[^\p{Cc}]{0,256}$/u;
const RESOURCE_TYPE_PATTERN = /^[a-z]{1,32}$/u;

/**
 * Devuelve los incumplimientos de forma de un resultado de observación (vacío si es válido).
 * Valida tipos, enumeraciones, límites de listas y coherencia entre status, failureCode y listas.
 */
export function observationIssues(value: unknown): ObservationIssueCode[] {
  const issues = new Set<ObservationIssueCode>();
  if (!isRecord(value) || !hasExactKeys(value, OBSERVATION_KEYS)) return ["observation_shape_invalid"];

  const { status, failureCode, requestedHostname, observedAt, cookies, webStorage, thirdPartyRequests, discardedEntries } = value;
  if (status !== "observed" && status !== "failed") issues.add("observation_status_invalid");
  if (failureCode !== null && !PUBLIC_AUDIT_V2_BROWSER_FAILURE_CODES.includes(failureCode as never)) {
    issues.add("observation_failure_code_invalid");
  }
  if ((status === "observed") !== (failureCode === null)) issues.add("observation_failure_code_inconsistent");
  if (!isHostname(requestedHostname)) issues.add("observation_hostname_invalid");
  if (!isIsoTimestamp(observedAt)) issues.add("observation_observed_at_invalid");
  if (!Number.isSafeInteger(discardedEntries) || (discardedEntries as number) < 0) issues.add("observation_discarded_entries_invalid");

  checkList(cookies, MAX_COOKIES, "cookies", isCookie, issues);
  checkList(webStorage, MAX_STORAGE_KEYS, "web_storage", isStorageEntry, issues);
  checkList(thirdPartyRequests, MAX_THIRD_PARTY_REQUESTS, "third_party_requests", isThirdPartyRequest, issues);

  if (status === "failed" && [cookies, webStorage, thirdPartyRequests].some((list) => Array.isArray(list) && list.length > 0)) {
    issues.add("observation_failed_lists_not_empty");
  }
  return [...issues];
}

function checkList(
  value: unknown,
  max: number,
  prefix: "cookies" | "web_storage" | "third_party_requests",
  isEntry: (entry: unknown) => boolean,
  issues: Set<ObservationIssueCode>,
): void {
  if (!Array.isArray(value)) {
    issues.add("observation_shape_invalid");
    return;
  }
  if (value.length > max) issues.add(`${prefix}_limit_exceeded` as ObservationIssueCode);
  if (!value.every(isEntry)) issues.add(`${prefix}_entry_invalid` as ObservationIssueCode);
}

function isCookie(value: unknown): boolean {
  return isRecord(value) && hasExactKeys(value, COOKIE_KEYS) &&
    isNameText(value.name) && isHostname(value.domain) &&
    typeof value.secure === "boolean" && typeof value.httpOnly === "boolean" &&
    SAME_SITE_VALUES.includes(value.sameSite) && typeof value.session === "boolean" &&
    value.setBy === "unknown";
}

function isStorageEntry(value: unknown): boolean {
  return isRecord(value) && hasExactKeys(value, STORAGE_KEYS) &&
    STORAGE_KIND_VALUES.includes(value.storageKind) && isNameText(value.keyName) && isHostname(value.hostname);
}

function isThirdPartyRequest(value: unknown): boolean {
  return isRecord(value) && hasExactKeys(value, THIRD_PARTY_KEYS) &&
    isHostname(value.hostname) && typeof value.resourceType === "string" && RESOURCE_TYPE_PATTERN.test(value.resourceType) &&
    (value.statusCode === null || (Number.isInteger(value.statusCode) && (value.statusCode as number) >= 100 && (value.statusCode as number) <= 599)) &&
    OUTCOME_VALUES.includes(value.outcome) && typeof value.hasIdentifierParam === "boolean";
}

function isHostname(value: unknown): boolean {
  return typeof value === "string" && value.length <= 253 && HOSTNAME_PATTERN.test(value);
}

function isNameText(value: unknown): boolean {
  return typeof value === "string" && NAME_PATTERN.test(value);
}

function isIsoTimestamp(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const time = Date.parse(value);
  return !Number.isNaN(time) && new Date(time).toISOString() === value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
