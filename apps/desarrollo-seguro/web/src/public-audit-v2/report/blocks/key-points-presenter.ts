import { KEY_POINTS_COPY } from "../../copy/key-points-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import type { KeyFact } from "./facts/key-fact.js";
import { selectKeyFacts } from "./facts/select-key-facts.js";

export type KeyPointsModel = {
  readonly points: readonly KeyFact[];
  /** Hallazgos técnicos acreditados que no caben. */
  readonly omitted: number;
  /** Sin hallazgos acreditados: la frase que lo dice (completo o con partes sin comprobar). */
  readonly nothing: string | null;
};

const WEIGHTED_DIMENSIONS = ["privacy", "legal", "performance", "security"] as const;

/** «Lo que debes saber». Los jurídicos acreditados van justo encima, en su tarjeta completa: aquí no se repiten. */
export function selectKeyPoints(report: PublicAuditReport, rejectStatedByScore = false): KeyPointsModel {
  const { facts, omittedTechnical } = selectKeyFacts(report, rejectStatedByScore);
  const accredited = report.findings.some(({ status }) => status === "accredited");
  return {
    points: facts,
    omitted: omittedTechnical,
    nothing: accredited ? null : nothingSentence(report),
  };
}

/** «Nada que corregir» solo con observación completa y sin partes pendientes (sin nota, provisional o dimensión sin evaluar). */
function nothingSentence(report: PublicAuditReport): string {
  if (report.coverage.essentialObservationStatus !== "complete") return KEY_POINTS_COPY.nothing.incomplete;
  return hasPendingParts(report) ? KEY_POINTS_COPY.nothing.pending : KEY_POINTS_COPY.nothing.complete;
}

function hasPendingParts(report: PublicAuditReport): boolean {
  const score = report.score as { state?: string; provisional?: boolean; dimensions?: Record<string, { status?: string }> };
  if (score.state === "not_evaluable" || score.provisional === true) return true;
  // Solo las dimensiones con peso: Transparencia y Accesibilidad sin evaluar no vuelven incompleto un informe.
  return WEIGHTED_DIMENSIONS.some((key) => score.dimensions?.[key]?.status === "not_evaluated");
}
