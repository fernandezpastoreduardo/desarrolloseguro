import { PUBLIC_AUDIT_SINGLE_SCORE_WEIGHTS_V1 } from "@desarrolloseguro/core/public-audit-single-score-v1";
import type { PublicAuditReport } from "../report-block.js";
import { selectSingleScore } from "./security-dimension-model.js";

/** Qué partes del informe mueven la nota. Sale de cada informe, no de una lista fija de nombres. */
export type DimensionGrouping = {
  /** Claves de fila que puntúan. */
  readonly scoring: ReadonlySet<string>;
  /** Cifra publicada de las partes que hoy no la tienen en `dimensions` (accesibilidad y transparencia). */
  readonly extraScores: Readonly<Partial<Record<string, number>>>;
};

/** Solo la rúbrica V3 sumaba Seguridad a la nota antes de la nota única. */
const RUBRIC_VERSION_WITH_SECURITY_IN_GLOBAL = "public-audit-rubric-v3";
const ROW_KEYS = { privacy: "privacy", legal: "legal-compliance", performance: "performance", security: "security", accessibility: "accessibility", transparency: "transparency" } as const;
const OUTSIDE_DIMENSIONS = ["accessibility", "transparency"] as const;

/** `null` si el informe no publica notas por parte: no se sabe qué pesa y no se agrupa. */
export function selectDimensionGrouping(report: PublicAuditReport): DimensionGrouping | null {
  const single = selectSingleScore(report);
  if (single === undefined) {
    const scoreV3 = "scoreV3" in report ? report.scoreV3 : undefined;
    if (scoreV3 === undefined) return null;
    const scoring = new Set<string>([ROW_KEYS.privacy, ROW_KEYS.legal, ROW_KEYS.performance]);
    if (report.rubricVersion === RUBRIC_VERSION_WITH_SECURITY_IN_GLOBAL) scoring.add(ROW_KEYS.security);
    return { scoring, extraScores: {} };
  }
  const scoring = new Set<string>();
  for (const key of Object.keys(ROW_KEYS) as (keyof typeof ROW_KEYS)[]) {
    if (PUBLIC_AUDIT_SINGLE_SCORE_WEIGHTS_V1[key] > 0 || single.dimensions[key]?.status === "scored") scoring.add(ROW_KEYS[key]);
  }
  const extraScores: Partial<Record<string, number>> = {};
  for (const key of OUTSIDE_DIMENSIONS) {
    const published = single.dimensions[key];
    if (published?.status === "scored") extraScores[ROW_KEYS[key]] = published.score;
  }
  return { scoring, extraScores };
}
