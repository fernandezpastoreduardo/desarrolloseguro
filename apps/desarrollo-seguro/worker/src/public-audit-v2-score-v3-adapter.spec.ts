import { describe, expect, it } from "vitest";
import type { ActiveFinding, DimensionState } from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import {
  ABSENCE_NOTICE_STAGE_REF,
  CONSENT_STAGE_REF,
  absenceStageState,
  buildPublicAuditV2ScoreV3Input,
  type PublicAuditV2ScoreV3Source,
} from "./public-audit-v2-score-v3-adapter.js";
import {
  PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1,
  resolveScoreV3WeightTable,
  type PublicAuditScoreV3WeightsParameter,
} from "./public-audit-v2-score-v3-weights.js";

const scored = (score: number): DimensionState => ({ status: "scored", score });
const NOT_EVALUATED: DimensionState = { status: "not_evaluated" };

function source(overrides: Partial<PublicAuditV2ScoreV3Source> = {}): PublicAuditV2ScoreV3Source {
  return {
    essentialObservation: "complete",
    dimensions: { privacy: scored(100), legal: scored(100), performance: scored(100) },
    consentStage: "not_applicable",
    nonExemptCookiesBeforeChoice: false,
    activeFindings: [],
    ...overrides,
  };
}

const finding = (findingRef: string, capReason: ActiveFinding["capReason"]): ActiveFinding => ({ findingRef, capReason });

describe("parámetro versionado de pesos V3", () => {
  it("fija la tabla base 45/45/10 y la tabla de rendimiento bajo 40/40/20 con umbral 80", () => {
    expect(PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1).toEqual({
      version: "public-audit-score-v3-weights-v1",
      normal: { privacy: 45, legal: 45, performance: 10 },
      lowPerformance: { threshold: 80, weights: { privacy: 40, legal: 40, performance: 20 } },
    });
  });

  it("usa la tabla base con rendimiento igual a 80 (umbral no estricto)", () => {
    const table = resolveScoreV3WeightTable(PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1, scored(80));
    expect(table.base).toEqual({ privacy: 45, legal: 45, performance: 10 });
    expect(table.lowPerformance).toEqual({ threshold: 80, performanceWeight: 20 });
  });

  it("sube el peso de rendimiento a 20 y baja privacidad y legal a 40 con rendimiento de 79", () => {
    const table = resolveScoreV3WeightTable(PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1, scored(79));
    expect(table.base).toEqual({ privacy: 40, legal: 40, performance: 20 });
    expect(table.lowPerformance.performanceWeight).toBe(20);
  });

  it("usa la tabla base cuando el rendimiento no se ha puntuado", () => {
    const table = resolveScoreV3WeightTable(PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1, NOT_EVALUATED);
    expect(table.base).toEqual({ privacy: 45, legal: 45, performance: 10 });
  });

  it("acepta otro parámetro versionado sin cambiar el código del adaptador", () => {
    const custom: PublicAuditScoreV3WeightsParameter = {
      version: "test-weights",
      normal: { privacy: 40, legal: 40, performance: 20 },
      lowPerformance: { threshold: 90, weights: { privacy: 30, legal: 30, performance: 40 } },
    };
    const input = buildPublicAuditV2ScoreV3Input(source({
      dimensions: { privacy: scored(50), legal: scored(100), performance: scored(85) },
    }), custom);
    expect(input.weights.base).toEqual({ privacy: 30, legal: 30, performance: 40 });
  });
});

describe("estado de la etapa de ausencia", () => {
  it("es no aplica sin cookies no exentas antes de elegir", () => {
    expect(absenceStageState(false)).toBe("not_applicable");
  });

  it("es indeterminada con cookies no exentas antes de elegir (Luna fuera del MVP)", () => {
    expect(absenceStageState(true)).toBe("indeterminate");
  });

  it("es indeterminada si el hecho no se ha podido determinar, sin asumir «no aplica»", () => {
    expect(absenceStageState(null)).toBe("indeterminate");
  });
});

describe("buildPublicAuditV2ScoreV3Input", () => {
  it("traslada dimensiones, observación esencial y hallazgos sin modificarlos", () => {
    const findings = [finding("f1", null)];
    const input = buildPublicAuditV2ScoreV3Input(source({ activeFindings: findings }));
    expect(input.essentialObservation).toBe("complete");
    expect(input.dimensions).toEqual({ privacy: scored(100), legal: scored(100), performance: scored(100) });
    expect(input.activeFindings).toBe(findings);
  });

  it("produce las dos etapas con referencias fijas y en orden", () => {
    const input = buildPublicAuditV2ScoreV3Input(source({ consentStage: "applicable", nonExemptCookiesBeforeChoice: true }));
    expect(input.stages).toEqual([
      { stageRef: CONSENT_STAGE_REF, state: "applicable" },
      { stageRef: ABSENCE_NOTICE_STAGE_REF, state: "indeterminate" },
    ]);
  });

  it("aplica la tabla baja cuando el rendimiento está por debajo de 80", () => {
    const input = buildPublicAuditV2ScoreV3Input(source({
      dimensions: { privacy: scored(100), legal: scored(100), performance: scored(79) },
    }));
    expect(input.weights.base).toEqual({ privacy: 40, legal: 40, performance: 20 });
  });
});
