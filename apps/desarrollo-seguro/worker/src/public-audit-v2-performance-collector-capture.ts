import type { PublicAuditV2PerformanceMetricsInput } from "./public-audit-v2-performance-metrics-types.js";

/**
 * Traduce la lectura cruda de la página (no confiable) a las entradas planas que consumen las métricas puras (tarea 3).
 * Módulo puro. Valida la forma (listas, objetos, tipos primitivos y tipos observados); los valores numéricos se
 * validan después en cada cálculo de métrica (fail-closed), así que una entrada con números inválidos deja esa
 * métrica en `null` en lugar de sustituirla.
 */

const REQUIRED_OBSERVED_TYPES = ["paint", "largest-contentful-paint", "layout-shift", "longtask"] as const;

export type PerformanceCaptureIssue =
  | "capture_not_object"
  | "observer_unsupported"
  | "entry_list_malformed"
  | "navigation_entry_count"
  | "entry_field_malformed";

export type PerformanceCaptureMapping =
  | { readonly ok: true; readonly input: Omit<PublicAuditV2PerformanceMetricsInput, "finishedRequests"> }
  | { readonly ok: false; readonly issue: PerformanceCaptureIssue };

type UnknownRecord = Record<string, unknown>;

export function mapPerformanceCapture(raw: unknown): PerformanceCaptureMapping {
  if (!isRecord(raw)) return { ok: false, issue: "capture_not_object" };

  const observed = raw.observedTypes;
  if (!Array.isArray(observed) || !REQUIRED_OBSERVED_TYPES.every((type) => observed.includes(type))) {
    return { ok: false, issue: "observer_unsupported" };
  }

  const paints = recordList(raw.paints);
  const largestContentfulPaints = recordList(raw.largestContentfulPaints);
  const layoutShifts = recordList(raw.layoutShifts);
  const longTasks = recordList(raw.longTasks);
  const navigations = recordList(raw.navigations);
  if (paints === null || largestContentfulPaints === null || layoutShifts === null || longTasks === null || navigations === null) {
    return { ok: false, issue: "entry_list_malformed" };
  }

  if (navigations.length !== 1) return { ok: false, issue: "navigation_entry_count" };
  const [navigation] = navigations;
  if (typeof navigation.loadEventEnd !== "number") return { ok: false, issue: "entry_field_malformed" };

  const mappedPaints = mapEntries(paints, (entry) =>
    typeof entry.name === "string" && typeof entry.startTime === "number"
      ? { name: entry.name, startTime: entry.startTime }
      : null);
  const mappedLcp = mapEntries(largestContentfulPaints, (entry) =>
    typeof entry.startTime === "number" ? { startTime: entry.startTime } : null);
  const mappedShifts = mapEntries(layoutShifts, (entry) =>
    typeof entry.startTime === "number" && typeof entry.value === "number" && typeof entry.hadRecentInput === "boolean"
      ? { startTime: entry.startTime, value: entry.value, hadRecentInput: entry.hadRecentInput }
      : null);
  const mappedLongTasks = mapEntries(longTasks, (entry) =>
    typeof entry.startTime === "number" && typeof entry.duration === "number"
      ? { startTime: entry.startTime, duration: entry.duration }
      : null);
  const mappedNavigations = mapEntries(navigations, (entry) =>
    typeof entry.startTime === "number" && typeof entry.responseStart === "number"
      ? { startTime: entry.startTime, responseStart: entry.responseStart }
      : null);
  if (mappedPaints === null || mappedLcp === null || mappedShifts === null || mappedLongTasks === null || mappedNavigations === null) {
    return { ok: false, issue: "entry_field_malformed" };
  }

  return {
    ok: true,
    input: {
      loadEventEndMs: navigation.loadEventEnd,
      paints: mappedPaints,
      largestContentfulPaints: mappedLcp,
      layoutShifts: mappedShifts,
      longTasks: mappedLongTasks,
      navigations: mappedNavigations,
    },
  };
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Lista de objetos, o `null` si no es un array o contiene algo que no es objeto. */
function recordList(value: unknown): UnknownRecord[] | null {
  if (!Array.isArray(value)) return null;
  return value.every(isRecord) ? value : null;
}

/** Mapea cada entrada; si alguna no cumple el tipo esperado, la lista entera se rechaza (`null`). */
function mapEntries<T>(entries: UnknownRecord[], map: (entry: UnknownRecord) => T | null): T[] | null {
  const mapped: T[] = [];
  for (const entry of entries) {
    const result = map(entry);
    if (result === null) return null;
    mapped.push(result);
  }
  return mapped;
}
