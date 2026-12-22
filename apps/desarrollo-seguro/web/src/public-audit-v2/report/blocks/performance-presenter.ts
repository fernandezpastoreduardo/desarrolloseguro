import type {
  PublicAuditPerformanceMeasurementV1,
  PublicAuditPerformanceMetricKeyV1,
  PublicAuditPerformanceProfileV1,
} from "@desarrolloseguro/core/public-audit-performance-measurement-v1";
import { PERFORMANCE_COPY, PERFORMANCE_PROVISIONAL_COPY } from "../../copy/performance-copy.js";
import type { ReportStateId } from "../../copy/report-state-copy.js";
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
  ttfbMs: PERFORMANCE_PROVISIONAL_COPY.ttfb,
  transferBytes: PERFORMANCE_COPY.metrics.transferBytes,
};

export type PerformanceTile =
  | { key: PublicAuditPerformanceMetricKeyV1; label: string; state: "measured"; value: string; unit: string }
  | { key: PublicAuditPerformanceMetricKeyV1; label: string; state: "not-measured" };

export type PerformanceProfile = {
  profile: PublicAuditPerformanceProfileV1;
  name: string;
  state: Extract<ReportStateId, "measured" | "not-measured">;
  throttling: string;
  /** Causa llana de un perfil no medido; `null` si se midió. */
  cause: string | null;
  tiles: PerformanceTile[];
};

export type PerformanceBar = { profile: PublicAuditPerformanceProfileV1; name: string; percent: number; text: string };
export type PerformanceComparisonRow = { key: PublicAuditPerformanceMetricKeyV1; label: string; bars: PerformanceBar[] };

export type PerformanceTechnicalRow = {
  field: string;
  /** Rótulo llano adicional (solo la puntuación); `null` en el resto. */
  label: string | null;
  /** Un valor crudo por perfil, en el orden de `PerformanceModel.technical.profiles`. */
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
  if (row.status !== "measured" || value === null) return { key, label, state: "not-measured" };
  const formatted = formatMetric(key, value);
  return { key, label, state: "measured", value: formatted.value, unit: formatted.unit };
}

function causeOf(row: PublicAuditPerformanceMeasurementV1): string | null {
  if (row.status === "measured") return null;
  return row.status === "not_measured_budget" ? PERFORMANCE_PROVISIONAL_COPY.causeBudget : PERFORMANCE_PROVISIONAL_COPY.causeFailed;
}

function buildProfile(row: PublicAuditPerformanceMeasurementV1): PerformanceProfile {
  return {
    profile: row.profile,
    name: PERFORMANCE_COPY.profiles[row.profile],
    state: row.status === "measured" ? "measured" : "not-measured",
    throttling: row.throttling === "none" ? PERFORMANCE_PROVISIONAL_COPY.throttlingDesktop : PERFORMANCE_PROVISIONAL_COPY.throttlingMobile,
    cause: causeOf(row),
    tiles: METRIC_ORDER.map((key) => buildTile(row, key)),
  };
}

function blockState(rows: readonly PublicAuditPerformanceMeasurementV1[]): PerformanceModel["state"] {
  const measured = rows.filter((row) => row.status === "measured").length;
  if (measured === 0) return "not-measured";
  return measured === PROFILE_ORDER.length ? "measured" : "incomplete";
}

function percentOf(value: number, maximum: number): number {
  if (value <= 0 || maximum <= 0) return 0;
  return Math.max(1, Math.round((value / maximum) * 100));
}

function buildComparison(rows: readonly PublicAuditPerformanceMeasurementV1[]): PerformanceComparisonRow[] | null {
  if (rows.length !== PROFILE_ORDER.length || rows.some((row) => row.status !== "measured")) return null;
  return METRIC_ORDER.flatMap((key) => {
    const values = rows.map((row) => row.metrics[key]);
    // Una cifra ausente en un perfil medido rompe el contrato: la fila no se pinta en vez de inventar un cero.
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
}

function raw(value: number | string | null): string {
  return value === null ? "null" : String(value);
}

function buildTechnicalRows(rows: readonly PublicAuditPerformanceMeasurementV1[]): PerformanceTechnicalRow[] {
  const field = (name: string, read: (row: PublicAuditPerformanceMeasurementV1) => number | string | null, label: string | null = null) =>
    ({ field: name, label, values: rows.map((row) => raw(read(row))) });
  return [
    field("profile", (row) => row.profile),
    field("status", (row) => row.status),
    field("throttling", (row) => row.throttling),
    ...METRIC_ORDER.map((key) => field(key, (row) => row.metrics[key])),
    field("score", (row) => row.score, PERFORMANCE_PROVISIONAL_COPY.scoreLabel),
    field("scoringVersion", (row) => row.scoringVersion),
    field("observedAt", (row) => row.observedAt),
    field("evidenceRef", (row) => row.evidenceRef),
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
