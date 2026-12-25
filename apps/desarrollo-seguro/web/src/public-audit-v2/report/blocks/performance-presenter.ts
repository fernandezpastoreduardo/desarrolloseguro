import type {
  PublicAuditPerformanceMeasurementV1,
  PublicAuditPerformanceMetricKeyV1,
  PublicAuditPerformanceProfileV1,
} from "@desarrolloseguro/core/public-audit-performance-measurement-v1";
import { PERFORMANCE_COPY, PERFORMANCE_APPROVED_COPY, PERFORMANCE_TECHNICAL_COPY } from "../../copy/performance-copy.js";
import { REPORT_STATE_COPY, type ReportStateId } from "../../copy/report-state-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { PERFORMANCE_METRIC_MEANING, PERFORMANCE_RATING_LABELS } from "../../copy/performance-rating-copy.js";
import { ratePerformanceMetric, type PerformanceRating } from "./performance-rating.js";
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
  | { key: PublicAuditPerformanceMetricKeyV1; label: string; state: "measured"; value: string; unit: string; assessment: { label: string; tone: PerformanceRating } | null; hint: string }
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
  technical: { profiles: PublicAuditPerformanceProfileV1[]; rows: PerformanceTechnicalRow[] };
};

function formatMetric(key: PublicAuditPerformanceMetricKeyV1, value: number): FormattedMetric {
  if (key === "cls") return formatLayoutShift(value);
  if (key === "transferBytes") return formatTransfer(value);
  return formatDuration(value);
}

function buildTile(row: PublicAuditPerformanceMeasurementV1, key: PublicAuditPerformanceMetricKeyV1): PerformanceTile {
  const label = METRIC_LABEL[key];
  const value = row.metrics[key];
  if (row.status !== "measured" || value === null) return { key, label, state: "not-measured" };
  const formatted = formatMetric(key, value);
  const rating = ratePerformanceMetric(key, value);
  return {
    key, label, state: "measured", value: formatted.value, unit: formatted.unit,
    assessment: rating === null ? null : { label: PERFORMANCE_RATING_LABELS[rating], tone: rating },
    hint: PERFORMANCE_METRIC_MEANING[key],
  };
}

function causeOf(row: PublicAuditPerformanceMeasurementV1): string | null {
  if (row.status === "measured") return null;
  return row.status === "not_measured_budget" ? PERFORMANCE_APPROVED_COPY.causeBudget : PERFORMANCE_APPROVED_COPY.causeFailed;
}

function throttlingOf(row: PublicAuditPerformanceMeasurementV1): string {
  return row.throttling === "none" ? PERFORMANCE_APPROVED_COPY.throttlingDesktop : PERFORMANCE_APPROVED_COPY.throttlingMobile;
}

function buildProfile(row: PublicAuditPerformanceMeasurementV1): PerformanceProfile {
  return {
    profile: row.profile,
    name: PERFORMANCE_COPY.profiles[row.profile],
    state: row.status === "measured" ? "measured" : "not-measured",
    throttling: throttlingOf(row),
    cause: causeOf(row),
    tiles: METRIC_ORDER.map((key) => buildTile(row, key)),
  };
}

function blockState(rows: readonly PublicAuditPerformanceMeasurementV1[]): PerformanceModel["state"] {
  const measured = rows.filter((row) => row.status === "measured").length;
  if (measured === 0) return "not-measured";
  return measured === PROFILE_ORDER.length ? "measured" : "incomplete";
}

function raw(value: number | string | null): string {
  return value === null ? PERFORMANCE_APPROVED_COPY.noData : String(value);
}

function buildTechnicalRows(rows: readonly PublicAuditPerformanceMeasurementV1[]): PerformanceTechnicalRow[] {
  const field = (label: string, read: (row: PublicAuditPerformanceMeasurementV1) => number | string | null, note: string | null = null) =>
    ({ label, note, values: rows.map((row) => raw(read(row))) });
  return [
    field(PERFORMANCE_TECHNICAL_COPY.state, (row) => REPORT_STATE_COPY[row.status === "measured" ? "measured" : "not-measured"].label),
    field(PERFORMANCE_TECHNICAL_COPY.throttling, (row) => throttlingOf(row)),
    ...METRIC_ORDER.map((key) => field(METRIC_LABEL[key], (row) => row.metrics[key])),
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
    technical: { profiles: rows.map((row) => row.profile), rows: buildTechnicalRows(rows) },
  };
}

/** Presentador puro del bloque. `null` si el informe no trae `performanceMeasurements`. */
export function selectPerformance(report: PublicAuditReport): PerformanceModel | null {
  if (!("performanceMeasurements" in report) || report.performanceMeasurements === undefined) return null;
  return buildPerformanceModel(report.performanceMeasurements);
}
