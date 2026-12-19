import type { ReportStateId } from "../copy/report-state-copy.js";

const INTERNAL_STATE_TO_REPORT_STATE: Readonly<Record<string, ReportStateId>> = {
  measured: "measured",
  observed: "measured",
  not_measured: "not-measured",
  budget_exhausted: "not-measured",
  not_implemented: "not-measured",
  incomplete: "incomplete",
  partial: "incomplete",
  not_evaluable: "not-evaluable",
  unknown: "not-evaluable",
  failed: "stage-failed",
};

/**
 * Traduce el estado interno de una medición al vocabulario cerrado (spec §4.4).
 * Devuelve `null` si el estado no está en el vocabulario: el llamante decide qué mostrar, sin valor por defecto
 * que pueda esconder un estado nuevo.
 */
export function resolveReportState(internalState: string): ReportStateId | null {
  return INTERNAL_STATE_TO_REPORT_STATE[internalState] ?? null;
}
