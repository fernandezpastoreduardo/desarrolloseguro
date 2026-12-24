/**
 * Recorrido integrado del adaptador T5a: datos de evaluación V2 → `buildPublicAuditV2ScoreV3Input` →
 * `assessPublicAuditScoreV3`. Cada escenario deja la evidencia de entrada por etapa y el resultado final.
 */
import { describe, expect, it } from "vitest";
import { assessPublicAuditScoreV3, type DimensionState, type ScoreResult } from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import {
  buildPublicAuditV2ScoreV3Input,
  type PublicAuditV2ScoreV3Source,
} from "./public-audit-v2-score-v3-adapter.js";

const scored = (score: number): DimensionState => ({ status: "scored", score });

type ChainEvidence = {
  readonly scenario: string;
  readonly stages: ReadonlyArray<{ readonly stageRef: string; readonly state: string }>;
  readonly weights: unknown;
  readonly result: ScoreResult;
};

function run(scenario: string, source: PublicAuditV2ScoreV3Source): ChainEvidence {
  const input = buildPublicAuditV2ScoreV3Input(source);
  const result = assessPublicAuditScoreV3(input);
  return { scenario, stages: input.stages, weights: input.weights, result };
}

describe("recorrido adaptador V3 → assessPublicAuditScoreV3", () => {
  it("evaluación completa con rendimiento bajo: usa 40/40/20 y permite sello en el módulo", () => {
    const evidence = run("complete-low-performance", {
      essentialObservation: "complete",
      dimensions: { privacy: scored(50), legal: scored(100), performance: scored(70) },
      consentStage: "not_applicable",
      nonExemptCookiesBeforeChoice: false,
      activeFindings: [],
    });
    expect(evidence.stages).toEqual([
      { stageRef: "consent_stage", state: "not_applicable" },
      { stageRef: "absence_notice_rule", state: "not_applicable" },
    ]);
    expect(evidence.result).toMatchObject({
      score: 74,
      appliedCap: null,
      coverage: 100,
      completeness: "complete",
      provisional: false,
      sealAllowed: true,
      unavailableReason: null,
    });
  });

  it("rendimiento bajo con legal no evaluada: nota 40/40/20 sobre medidas y cobertura 45/45/10 (55)", () => {
    const evidence = run("low-performance-legal-not-evaluated", {
      essentialObservation: "complete",
      dimensions: { privacy: scored(50), legal: { status: "not_evaluated" }, performance: scored(70) },
      consentStage: "not_applicable",
      nonExemptCookiesBeforeChoice: false,
      activeFindings: [],
    });
    expect(evidence.result).toMatchObject({ score: 57, coverage: 55, sealAllowed: false });
  });

  it("cookies no exentas antes de elegir: etapa de ausencia indeterminada, nota provisional y sin sello", () => {
    const evidence = run("absence-pending", {
      essentialObservation: "complete",
      dimensions: { privacy: scored(50), legal: scored(100), performance: scored(70) },
      consentStage: "not_applicable",
      nonExemptCookiesBeforeChoice: true,
      activeFindings: [],
    });
    expect(evidence.stages[1]).toEqual({ stageRef: "absence_notice_rule", state: "indeterminate" });
    expect(evidence.result).toMatchObject({
      score: 74,
      completeness: "partial",
      provisional: true,
      sealAllowed: false,
    });
  });

  it("etapa de consentimiento indeterminada: provisional y sin sello aunque la ausencia sea no aplica", () => {
    const evidence = run("consent-indeterminate", {
      essentialObservation: "complete",
      dimensions: { privacy: scored(100), legal: scored(100), performance: scored(95) },
      consentStage: "indeterminate",
      nonExemptCookiesBeforeChoice: false,
      activeFindings: [],
    });
    expect(evidence.result).toMatchObject({ score: 100, provisional: true, sealAllowed: false, completeness: "partial" });
  });

  it("hallazgo con tope 50 limita la nota final con rendimiento normal", () => {
    const evidence = run("cap-50", {
      essentialObservation: "complete",
      dimensions: { privacy: scored(50), legal: scored(100), performance: scored(80) },
      consentStage: "applicable",
      nonExemptCookiesBeforeChoice: false,
      activeFindings: [{ findingRef: "tracking-before-choice", capReason: "informative_breach_accredited" }],
    });
    // Sin tope la media sería 76 (45/45/10 con rendimiento 80); el tope 50 la limita.
    expect(evidence.result).toMatchObject({ score: 50, appliedCap: 50 });
  });

  it("con varios topes se aplica el mínimo, y un hallazgo sin tope no limita", () => {
    const evidence = run("caps-minimum", {
      essentialObservation: "complete",
      dimensions: { privacy: scored(100), legal: scored(100), performance: scored(100) },
      consentStage: "applicable",
      nonExemptCookiesBeforeChoice: false,
      activeFindings: [
        { findingRef: "candidate", capReason: null },
        { findingRef: "informative", capReason: "informative_breach_accredited" },
        { findingRef: "absence", capReason: "no_notice_non_exempt_cookies" },
      ],
    });
    expect(evidence.result).toMatchObject({ score: 39, appliedCap: 39 });
  });

  it("observación esencial fallida: sin nota y con motivo, sin inventar valor", () => {
    const evidence = run("essential-failed", {
      essentialObservation: "failed",
      dimensions: { privacy: scored(100), legal: scored(100), performance: scored(100) },
      consentStage: "not_applicable",
      nonExemptCookiesBeforeChoice: false,
      activeFindings: [],
    });
    expect(evidence.result).toMatchObject({
      score: null,
      unavailableReason: "essential_observation_incomplete",
      provisional: false,
      sealAllowed: false,
    });
  });

  it("rendimiento no medido: la nota usa privacidad y legal con pesos base, provisional y sin sello por cobertura incompleta", () => {
    const evidence = run("performance-not-measured", {
      essentialObservation: "complete",
      dimensions: { privacy: scored(50), legal: scored(100), performance: { status: "not_evaluated" } },
      consentStage: "not_applicable",
      nonExemptCookiesBeforeChoice: false,
      activeFindings: [],
    });
    // Dictamen 37, punto 8: la dimensión de rendimiento no evaluada (peso 10) hace la nota parcial y provisional.
    expect(evidence.result).toMatchObject({ score: 75, coverage: 90, completeness: "partial", provisional: true, sealAllowed: false });
  });
});
