import { describe, expect, it } from "vitest";
import {
  assessPublicAuditScoreV3,
  type ActiveFinding,
  type DimensionState,
  type ScoreInput,
  type ScoreWeightTable,
  type StageInput,
} from "./public-audit-rubric-v3-score.js";

// Mismos pesos que la suite de la nota V3 (decididos en la spec «Nota final», 2026-12-22).
const WEIGHTS: ScoreWeightTable = {
  base: { privacy: 45, legal: 45, performance: 10 },
  lowPerformance: { threshold: 80, weights: { privacy: 40, legal: 40, performance: 20 } },
};
const scored = (score: number): DimensionState => ({ status: "scored", score });
const STAGES: StageInput[] = [
  { stageRef: "consent-before", state: "applicable" },
  { stageRef: "consent-after", state: "not_applicable" },
];

function input(dimensionScore: number, activeFindings: ActiveFinding[]): ScoreInput {
  return {
    essentialObservation: "complete",
    dimensions: { privacy: scored(dimensionScore), legal: scored(dimensionScore), performance: scored(dimensionScore) },
    stages: STAGES,
    activeFindings,
    weights: WEIGHTS,
  };
}

/** Dictamen C.bis: la nota final es min(calculada, 50) cuando hay exposición efectiva por https_redirect_missing. */
describe("tope https_redirect_missing sobre la nota final (dictamen C.bis)", () => {
  it("una nota calculada alta queda limitada a 50", () => {
    expect(assessPublicAuditScoreV3(input(90, [{ findingRef: "http", capReason: "https_redirect_missing" }])))
      .toMatchObject({ score: 50, appliedCap: 50 });
  });

  it("una nota calculada ya inferior a 50 no sube ni cambia", () => {
    expect(assessPublicAuditScoreV3(input(30, [{ findingRef: "http", capReason: "https_redirect_missing" }])))
      .toMatchObject({ score: 30, appliedCap: 50 });
  });

  it("sin exposición efectiva (ningún hallazgo activo con tope) la nota no se limita", () => {
    expect(assessPublicAuditScoreV3(input(90, []))).toMatchObject({ score: 90, appliedCap: null });
  });

  it("un candidato o hallazgo no localizado con capReason null no limita la nota", () => {
    expect(assessPublicAuditScoreV3(input(90, [{ findingRef: "http", capReason: null }])))
      .toMatchObject({ score: 90, appliedCap: null });
  });
});
