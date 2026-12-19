/**
 * Validador de entrada de la pieza D (candidato específico). Fail-closed: cualquier forma, tipo, valor o campo no
 * previsto rechaza la entrada. Devuelve solo las rutas de los campos rechazados, nunca los valores, para no copiar
 * datos observados a los diagnósticos.
 */
import { PUBLIC_AUDIT_V2_LI_NOT_EVALUABLE_REASONS, type PublicAuditV2LiOptionState } from "./public-audit-v2-li-options-types.js";
import {
  TECH_CATALOG_PURPOSES,
  TECH_CATALOG_STORAGE_TYPES,
  type TechCatalogPurpose,
  type TechCatalogStorageType,
} from "./public-audit-v2-tech-catalog-types.js";
import type {
  PublicAuditV2LiCandidateContext,
  PublicAuditV2LiCandidateInput,
  PublicAuditV2LiCandidateOption,
  PublicAuditV2LiCandidateRequestItem,
  PublicAuditV2LiCandidateStorageItem,
  PublicAuditV2LiCandidateTechActivity,
} from "./public-audit-v2-li-candidate-types.js";

export type PublicAuditV2LiCandidateInputValidation =
  | { ok: true; input: PublicAuditV2LiCandidateInput }
  | { ok: false; invalidPaths: string[] };

const MAX_OPTIONS = 50;
const MAX_ITEMS = 200;
const CONTEXT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const PROVIDER_ID = /^[a-z0-9][a-z0-9-]{1,62}$/;
const HOSTNAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const MAX_PATHNAME = 2048;
const MAX_STORAGE_NAME = 256;

type Collector = { paths: string[] };

export function validatePublicAuditV2LiCandidateInput(raw: unknown): PublicAuditV2LiCandidateInputValidation {
  const collector: Collector = { paths: [] };
  const root = readRecord(collector, "input", raw, ["contexts"]);
  if (!root) return { ok: false, invalidPaths: collector.paths };
  const contexts = readTuple(collector, "input.contexts", root.contexts, 2);
  if (!contexts) return { ok: false, invalidPaths: collector.paths };
  const parsed = contexts.map((item, index) => readContext(collector, `contexts[${index}]`, item));
  if (collector.paths.length > 0 || parsed.some((item) => item === undefined)) {
    return { ok: false, invalidPaths: collector.paths };
  }
  const [first, second] = parsed as [PublicAuditV2LiCandidateContext, PublicAuditV2LiCandidateContext];
  return { ok: true, input: { contexts: [first, second] } };
}

function readContext(collector: Collector, path: string, raw: unknown): PublicAuditV2LiCandidateContext | undefined {
  const record = readRecord(collector, path, raw, ["contextId", "cleanContext", "options", "techActivity"]);
  if (!record) return undefined;
  const contextId = readString(collector, `${path}.contextId`, record.contextId, CONTEXT_ID);
  const cleanContext = readBoolean(collector, `${path}.cleanContext`, record.cleanContext);
  const options = readOptionsReading(collector, `${path}.options`, record.options);
  const techActivity = readTechActivity(collector, `${path}.techActivity`, record.techActivity);
  if (contextId === undefined || cleanContext === undefined || !options || !techActivity) return undefined;
  return { contextId, cleanContext, options, techActivity };
}

function readOptionsReading(
  collector: Collector,
  path: string,
  raw: unknown,
): PublicAuditV2LiCandidateContext["options"] | undefined {
  const record = readRecord(collector, path, raw, ["status", "options", "reason"]);
  if (!record) return undefined;
  if (record.status === "not_evaluable") {
    if (!hasOnlyKeys(record, ["status", "reason"])) return fail(collector, path);
    const reason = readEnum(collector, `${path}.reason`, record.reason, PUBLIC_AUDIT_V2_LI_NOT_EVALUABLE_REASONS);
    return reason === undefined ? undefined : { status: "not_evaluable", reason };
  }
  if (record.status !== "measured" || !hasOnlyKeys(record, ["status", "options"])) {
    return fail(collector, `${path}.status`);
  }
  const items = readArray(collector, `${path}.options`, record.options, MAX_OPTIONS);
  if (!items) return undefined;
  const options = items.map((item, index) => readOption(collector, `${path}.options[${index}]`, item));
  if (options.some((item) => item === undefined)) return undefined;
  return { status: "measured", options: options as PublicAuditV2LiCandidateOption[] };
}

function readOption(collector: Collector, path: string, raw: unknown): PublicAuditV2LiCandidateOption | undefined {
  const record = readRecord(collector, path, raw, ["semantics", "state", "providerId", "purpose"]);
  if (!record) return undefined;
  const semantics = readEnum(collector, `${path}.semantics`, record.semantics, ["direct", "inverted"] as const);
  const state = readEnum<PublicAuditV2LiOptionState>(collector, `${path}.state`, record.state, ["active", "inactive"]);
  const providerId = readNullable(collector, `${path}.providerId`, record.providerId, (value) =>
    typeof value === "string" && PROVIDER_ID.test(value) ? value : undefined,
  );
  const purpose = readNullable(collector, `${path}.purpose`, record.purpose, (value) =>
    typeof value === "string" && (TECH_CATALOG_PURPOSES as readonly string[]).includes(value)
      ? (value as TechCatalogPurpose)
      : undefined,
  );
  if (semantics === undefined || state === undefined || providerId === undefined || purpose === undefined) {
    return undefined;
  }
  return { semantics, state, providerId, purpose };
}

function readTechActivity(
  collector: Collector,
  path: string,
  raw: unknown,
): PublicAuditV2LiCandidateTechActivity | undefined {
  const record = readRecord(collector, path, raw, ["status", "storage", "requests", "reason"]);
  if (!record) return undefined;
  if (record.status === "not_evaluable") {
    if (!hasOnlyKeys(record, ["status", "reason"])) return fail(collector, path);
    if (record.reason !== "activity_unavailable") return fail(collector, `${path}.reason`);
    return { status: "not_evaluable", reason: "activity_unavailable" };
  }
  if (record.status !== "measured" || !hasOnlyKeys(record, ["status", "storage", "requests"])) {
    return fail(collector, `${path}.status`);
  }
  const storageRaw = readArray(collector, `${path}.storage`, record.storage, MAX_ITEMS);
  const requestsRaw = readArray(collector, `${path}.requests`, record.requests, MAX_ITEMS);
  if (!storageRaw || !requestsRaw) return undefined;
  const storage = storageRaw.map((item, index) => readStorageItem(collector, `${path}.storage[${index}]`, item));
  const requests = requestsRaw.map((item, index) => readRequestItem(collector, `${path}.requests[${index}]`, item));
  if (storage.some((item) => item === undefined) || requests.some((item) => item === undefined)) return undefined;
  return {
    status: "measured",
    storage: storage as PublicAuditV2LiCandidateStorageItem[],
    requests: requests as PublicAuditV2LiCandidateRequestItem[],
  };
}

function readStorageItem(collector: Collector, path: string, raw: unknown): PublicAuditV2LiCandidateStorageItem | undefined {
  const record = readRecord(collector, path, raw, ["type", "name"]);
  if (!record) return undefined;
  const type = readEnum<TechCatalogStorageType>(collector, `${path}.type`, record.type, TECH_CATALOG_STORAGE_TYPES);
  const name = readString(collector, `${path}.name`, record.name, /^[A-Za-z0-9_.-]{1,256}$/, MAX_STORAGE_NAME);
  if (type === undefined || name === undefined) return undefined;
  return { type, name };
}

function readRequestItem(collector: Collector, path: string, raw: unknown): PublicAuditV2LiCandidateRequestItem | undefined {
  const record = readRecord(collector, path, raw, ["hostname", "pathname"]);
  if (!record) return undefined;
  const hostname = readString(collector, `${path}.hostname`, record.hostname, HOSTNAME);
  const pathname = readString(collector, `${path}.pathname`, record.pathname, /^\/[^?#\s]*$/, MAX_PATHNAME);
  if (hostname === undefined || pathname === undefined) return undefined;
  return { hostname, pathname };
}

/* Primitivas: cada una registra la ruta del fallo y devuelve undefined. */

function fail(collector: Collector, path: string): undefined {
  collector.paths.push(path);
  return undefined;
}

function readRecord(
  collector: Collector,
  path: string,
  raw: unknown,
  allowed: readonly string[],
): Record<string, unknown> | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return fail(collector, path);
  const record = raw as Record<string, unknown>;
  const unknownKeys = Object.keys(record).filter((key) => !allowed.includes(key));
  if (unknownKeys.length > 0) {
    collector.paths.push(...unknownKeys.map((key) => `${path}.${key}`));
    return undefined;
  }
  return record;
}

function hasOnlyKeys(record: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(record).every((key) => allowed.includes(key));
}

function readTuple(collector: Collector, path: string, raw: unknown, length: number): unknown[] | undefined {
  if (!Array.isArray(raw) || raw.length !== length) return fail(collector, path);
  return raw;
}

function readArray(collector: Collector, path: string, raw: unknown, maxItems: number): unknown[] | undefined {
  if (!Array.isArray(raw) || raw.length > maxItems) return fail(collector, path);
  return raw;
}

function readString(
  collector: Collector,
  path: string,
  raw: unknown,
  pattern: RegExp,
  maxLength = 128,
): string | undefined {
  if (typeof raw !== "string" || raw.length > maxLength || !pattern.test(raw)) return fail(collector, path);
  return raw;
}

function readBoolean(collector: Collector, path: string, raw: unknown): boolean | undefined {
  if (typeof raw !== "boolean") return fail(collector, path);
  return raw;
}

function readEnum<T extends string>(collector: Collector, path: string, raw: unknown, allowed: readonly T[]): T | undefined {
  if (typeof raw !== "string" || !(allowed as readonly string[]).includes(raw)) return fail(collector, path);
  return raw as T;
}

/** `null` es válido; cualquier otro valor pasa por `parse`, que devuelve undefined si no es válido. */
function readNullable<T>(
  collector: Collector,
  path: string,
  raw: unknown,
  parse: (value: unknown) => T | undefined,
): T | null | undefined {
  if (raw === null) return null;
  const parsed = parse(raw);
  if (parsed === undefined) return fail(collector, path);
  return parsed;
}
