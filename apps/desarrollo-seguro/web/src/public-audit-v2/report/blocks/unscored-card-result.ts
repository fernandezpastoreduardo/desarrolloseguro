import type { PublicAuditAccessibilityMeasurementV1 } from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";
import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import type { AccessibilityCardState } from "./dimension-summary-model.js";

const COPY = DIMENSION_SUMMARY_COPY.unscored;

/**
 * Qué salió en las comprobaciones de accesibilidad, para su tarjeta. Cada comprobación cuenta una vez: con incidencia si
 * algún perfil medido la confirma; evaluada si algún perfil medido la evaluó. Sin mediciones devuelve `undefined`.
 */
export function selectAccessibilityCardResult(
  rows: readonly PublicAuditAccessibilityMeasurementV1[] | undefined,
): readonly string[] | undefined {
  if (rows === undefined || rows.length === 0) return undefined;
  const measured = rows.filter((row) => row.status === "measured");
  const checks = measured.flatMap((row) => row.checks);
  const evaluated = new Set(checks.filter(({ state }) => state !== "not_evaluated").map(({ code }) => code));
  if (evaluated.size === 0) return [COPY.nothingChecked];
  const issues = new Set(checks.filter(({ state }) => state === "confirmed_issue").map(({ code }) => code));
  const outcome = issues.size === 0 ? COPY.noIssues(evaluated.size) : COPY.issues(issues.size, evaluated.size);
  const complete = new Set(measured.map(({ profile }) => profile)).size === 2 && measured.length === rows.length &&
    checks.every(({ state }) => state !== "not_evaluated");
  return complete ? [outcome] : [outcome, COPY.incomplete];
}

/** Línea de la tarjeta «Transparencia»: su nota y su detalle están en el bloque propio. */
export function selectTransparencyCardResult(state: AccessibilityCardState | undefined): readonly string[] | undefined {
  if (state === undefined) return undefined;
  // Incompleto: hay detalle en su apartado y alguna señal quedó sin medir.
  return state === "incomplete" ? [COPY.transparency.measured, COPY.incomplete] : [COPY.transparency[state]];
}
