import {
  PUBLIC_AUDIT_PERFORMANCE_PARTIAL_LOWER_BOUND_KEYS_V1,
  type PublicAuditPerformanceMeasurementV1,
  type PublicAuditPerformanceMetricKeyV1,
  type PublicAuditPerformanceProfileV1,
} from "@desarrolloseguro/core/public-audit-performance-measurement-v1";
import { PERFORMANCE_COPY, PERFORMANCE_APPROVED_COPY, PERFORMANCE_PARTIAL_COPY, PERFORMANCE_TECHNICAL_COPY } from "../../copy/performance-copy.js";
import { REPORT_STATE_COPY, type ReportStateId } from "../../copy/report-state-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { formatDuration, formatLayoutShift, formatTransfer, type FormattedMetric } from "./performance-format.js";

/** Posición del bloque en el informe (spec §6.2); registrado en F1b. */
export const PERFORMANCE_BLOCK_ORDER = 100;

const PROFILE_ORDER: readonly PublicAuditPerformanceProfileV1[] = ["mobile", "desktop"];
const METRIC_ORDER: readonly PublicAuditPerformanceMetricKeyV1[] = ["fcpMs", "lcpMs", "cls", "tbtMs", "ttfbMs", "transferBytes"];

const METRIC_LABEL: Readonly<Record<PublicAuditPerformanceMetricKeyV1, string>> = {
  fcpMs: PERFORMANCE_COPY.metrics.fcpMs,
  lcpMs: PERFORMANCE_COPY.metrics.lcpMs,
  cls: PERFORMANCE_COPY.metrics.cls,
  tbtMs: PERFORMANCE_COPY.metrics.tbtMs,
  ttfbMs: PERFORMANCE_APPROVED_COPY.ttfb,
  transferBytes: PERFORMANCE_COPY.metrics.transferBytes,
};

export type PerformanceTile =
  | { key: PublicAuditPerformanceMetricKeyV1; label: string; state: "measured"; value: string; unit: string; qualifier: string | null }
  | { key: PublicAuditPerformanceMetricKeyV1; label: string; state: "not-measured" };

export type PerformanceProfile = {
  profile: PublicAuditPerformanceProfileV1;
  name: string;
  state: Extract<ReportStateId, "measured" | "incomplete" | "not-measured">;
  throttling: string;
  /** Causa llana de un perfil no medido; `null` si se midió. */
  cause: string | null;
  /** Explicación de una medición parcial; `null` en el resto. */
  partialNote: string | null;
  tiles: PerformanceTile[];
};

export type PerformanceBar = { profile: PublicAuditPerformanceProfileV1; name: string; percent: number; text: string };
export type PerformanceComparisonRow = { key: PublicAuditPerformanceMetricKeyV1; label: string; bars: PerformanceBar[] };

export type PerformanceTechnicalRow = {
  /** Rótulo en español del dato (nunca el nombre del campo del contrato). */
  label: string;
  /** Texto asociado junto al dato (solo la puntuación técnica, B6); `null` en el resto. */
  note: string | null;
  /** Un valor por perfil, en el orden de `PerformanceModel.technical.profiles`; «Sin dato» si no hay valor. */
  values: string[];
};

export type PerformanceModel = {
  /** Medido (los dos perfiles), Incompleto (uno) o No medido (ninguno): Q5. */
  state: Extract<ReportStateId, "measured" | "incomplete" | "not-measured">;
  profiles: PerformanceProfile[];
  /** Solo con los dos perfiles medidos (Q6); `null` en otro caso. */
  comparison: PerformanceComparisonRow[] | null;
  technical: { profiles: PublicAuditPerformanceProfileV1[]; rows: PerformanceTechnicalRow[] };
};

function formatMetric(key: PublicAuditPerformanceMetricKeyV1, value: number): FormattedMetric {
  if (key === "cls") return formatLayoutShift(value);
  if (key === "transferBytes") return formatTransfer(value);
  return formatDuration(value);
}

function textOf(formatted: FormattedMetric): string {
  return formatted.unit === "" ? formatted.value : `${formatted.value} ${formatted.unit}`;
}

function buildTile(row: PublicAuditPerformanceMeasurementV1, key: PublicAuditPerformanceMetricKeyV1): PerformanceTile {
  const label = METRIC_LABEL[key];
  const value = row.metrics[key];
  if (value === null) return { key, label, state: "not-measured" };
  const formatted = formatMetric(key, value);
  return { key, label, state: "measured", value: formatted.value, unit: formatted.unit, qualifier: qualifierOf(row, key) };
}

/** «al menos» en las cifras de una medición parcial que solo son cotas inferiores. */
function qualifierOf(row: PublicAuditPerformanceMeasurementV1, key: PublicAuditPerformanceMetricKeyV1): string | null {
  const lowerBounds: readonly PublicAuditPerformanceMetricKeyV1[] = PUBLIC_AUDIT_PERFORMANCE_PARTIAL_LOWER_BOUND_KEYS_V1;
  return row.status === "measured_partial" && lowerBounds.includes(key) ? PERFORMANCE_PARTIAL_COPY.atLeast : null;
}

const PROFILE_STATE: Readonly<Record<PublicAuditPerformanceMeasurementV1["status"], PerformanceProfile["state"]>> = {
  measured: "measured",
  measured_partial: "incomplete",
  not_measured_budget: "not-measured",
  not_measured_failed: "not-measured",
};

function causeOf(row: PublicAuditPerformanceMeasurementV1): string | null {
  if (row.status === "measured" || row.status === "measured_partial") return null;
  return row.status === "not_measured_budget" ? PERFORMANCE_APPROVED_COPY.causeBudget : PERFORMANCE_APPROVED_COPY.causeFailed;
}

function throttlingOf(row: PublicAuditPerformanceMeasurementV1): string {
  return row.throttling === "none" ? PERFORMANCE_APPROVED_COPY.throttlingDesktop : PERFORMANCE_APPROVED_COPY.throttlingMobile;
}

function buildProfile(row: PublicAuditPerformanceMeasurementV1): PerformanceProfile {
  return {
    profile: row.profile,
    name: PERFORMANCE_COPY.profiles[row.profile],
    state: PROFILE_STATE[row.status],
    throttling: throttlingOf(row),
    cause: causeOf(row),
    partialNote: row.status === "measured_partial" ? PERFORMANCE_PARTIAL_COPY.cause : null,
    tiles: METRIC_ORDER.map((key) => buildTile(row, key)),
  };
}

function blockState(rows: readonly PublicAuditPerformanceMeasurementV1[]): PerformanceModel["state"] {
  const measured = rows.filter((row) => row.status === "measured").length;
  if (measured === 0 && rows.every((row) => row.status !== "measured_partial")) return "not-measured";
  return measured === PROFILE_ORDER.length ? "measured" : "incomplete";
}

/** Longitud proporcional a la escala común de la métrica (origen en cero, sin mínimo artificial). */
function percentOf(value: number, maximum: number): number {
  if (value <= 0 || maximum <= 0) return 0;
  return Math.round((value / maximum) * 1000) / 10;
}

function buildComparison(rows: readonly PublicAuditPerformanceMeasurementV1[]): PerformanceComparisonRow[] | null {
  if (rows.length !== PROFILE_ORDER.length || rows.some((row) => row.status !== "measured")) return null;
  const comparison = METRIC_ORDER.flatMap((key) => {
    const values = rows.map((row) => row.metrics[key]);
    // Sin dato en un perfil: la fila no se pinta (nunca una barra de longitud cero inventada).
    if (values.some((value) => value === null)) return [];
    const numbers = values as number[];
    const maximum = Math.max(...numbers);
    return [{
      key,
      label: METRIC_LABEL[key],
      bars: rows.map((row, index) => ({
        profile: row.profile,
        name: PERFORMANCE_COPY.profiles[row.profile],
        percent: percentOf(numbers[index]!, maximum),
        text: textOf(formatMetric(key, numbers[index]!)),
      })),
    }];
  });
  return comparison.length === 0 ? null : comparison;
}

function raw(value: number | string | null): string {
  return value === null ? PERFORMANCE_APPROVED_COPY.noData : String(value);
}

function buildTechnicalRows(rows: readonly PublicAuditPerformanceMeasurementV1[]): PerformanceTechnicalRow[] {
  const field = (label: string, read: (row: PublicAuditPerformanceMeasurementV1) => number | string | null, note: string | null = null) =>
    ({ label, note, values: rows.map((row) => raw(read(row))) });
  return [
    field(PERFORMANCE_TECHNICAL_COPY.state, (row) => REPORT_STATE_COPY[PROFILE_STATE[row.status]].label),
    field(PERFORMANCE_TECHNICAL_COPY.throttling, (row) => throttlingOf(row)),
    ...METRIC_ORDER.map((key) => field(METRIC_LABEL[key], (row) => {
      const value = row.metrics[key];
      const qualifier = qualifierOf(row, key);
      return value === null || qualifier === null ? value : `${qualifier} ${value}`;
    })),
    field(PERFORMANCE_APPROVED_COPY.scoreLabel, (row) => row.score, PERFORMANCE_APPROVED_COPY.scoreNote),
    field(PERFORMANCE_TECHNICAL_COPY.scoringVersion, (row) => row.scoringVersion),
    field(PERFORMANCE_TECHNICAL_COPY.observedAt, (row) => row.observedAt),
    field(PERFORMANCE_TECHNICAL_COPY.evidenceRef, (row) => row.evidenceRef),
  ];
}

/** Modelo a partir de las filas publicadas. `null` si no hay ninguna (ausente no es «no medido»). */
export function buildPerformanceModel(measurements: readonly PublicAuditPerformanceMeasurementV1[]): PerformanceModel | null {
  const rows = PROFILE_ORDER.flatMap((profile) => measurements.filter((row) => row.profile === profile));
  if (rows.length === 0) return null;
  return {
    state: blockState(rows),
    profiles: rows.map(buildProfile),
    comparison: buildComparison(rows),
    technical: { profiles: rows.map((row) => row.profile), rows: buildTechnicalRows(rows) },
  };
}

/** Presentador puro del bloque. `null` si el informe no trae `performanceMeasurements`. */
export function selectPerformance(report: PublicAuditReport): PerformanceModel | null {
  if (!("performanceMeasurements" in report) || report.performanceMeasurements === undefined) return null;
  return buildPerformanceModel(report.performanceMeasurements);
}
