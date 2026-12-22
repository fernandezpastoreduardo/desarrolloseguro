import { describe, expect, it } from "vitest";
import { assessPublicAuditScoreV3, type ActiveFinding, type DimensionState } from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import {
  ABSENCE_NOTICE_STAGE_REF,
  CONSENT_STAGE_REF,
  absenceStageState,
  buildPublicAuditV2PublishedScoreV3,
  buildPublicAuditV2ScoreV3Input,
  countScoreV3Resolution,
  resolveAppliedCapFindingRef,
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


const STAGED = (consent: "applicable" | "indeterminate" | "not_applicable", absence: "applicable" | "indeterminate" | "not_applicable") =>
  [
    { stageRef: CONSENT_STAGE_REF, state: consent },
    { stageRef: ABSENCE_NOTICE_STAGE_REF, state: absence },
  ] as const;

describe("countScoreV3Resolution (N de M sobre el catálogo V1)", () => {
  it("fija M en 5: tres dimensiones y dos etapas", () => {
    expect(countScoreV3Resolution({
      dimensions: { privacy: scored(1), legal: scored(1), performance: scored(1) },
      stages: STAGED("applicable", "applicable"),
    })).toEqual({ resolvedChecks: 5, totalChecks: 5 });
  });

  const DIMENSION_CASES: Array<[DimensionState, boolean]> = [
    [scored(0), true],
    [{ status: "not_applicable" }, true],
    [NOT_EVALUATED, false],
  ];
  for (const [state, resolves] of DIMENSION_CASES) {
    it(`cuenta una dimensión en ${state.status} como ${resolves ? "resuelta" : "no resuelta"}`, () => {
      expect(countScoreV3Resolution({
        dimensions: { privacy: state, legal: scored(1), performance: scored(1) },
        stages: STAGED("applicable", "applicable"),
      }).resolvedChecks).toBe(resolves ? 5 : 4);
    });
  }

  const STAGE_CASES: Array<["applicable" | "indeterminate" | "not_applicable", boolean]> = [
    ["applicable", true],
    ["not_applicable", true],
    ["indeterminate", false],
  ];
  for (const [state, resolves] of STAGE_CASES) {
    it(`cuenta una etapa en ${state} como ${resolves ? "resuelta" : "no resuelta"}`, () => {
      expect(countScoreV3Resolution({
        dimensions: { privacy: scored(1), legal: scored(1), performance: scored(1) },
        stages: STAGED(state, "applicable"),
      }).resolvedChecks).toBe(resolves ? 5 : 4);
    });
  }

  it("tabla combinada: todas las dimensiones no resueltas y ambas etapas indeterminadas dan N 0", () => {
    expect(countScoreV3Resolution({
      dimensions: { privacy: NOT_EVALUATED, legal: NOT_EVALUATED, performance: NOT_EVALUATED },
      stages: STAGED("indeterminate", "indeterminate"),
    })).toEqual({ resolvedChecks: 0, totalChecks: 5 });
  });

  it("una entrada del catálogo ausente es error y nunca se asume resuelta", () => {
    expect(() => countScoreV3Resolution({
      dimensions: { privacy: scored(1), legal: scored(1), performance: scored(1) },
      stages: [{ stageRef: CONSENT_STAGE_REF, state: "applicable" }],
    })).toThrow("public_audit_score_v3_catalog_entry_missing");
  });
});

describe("resolveAppliedCapFindingRef (referencia del tope)", () => {
  it("devuelve null si ningún hallazgo limita la nota", () => {
    expect(resolveAppliedCapFindingRef([finding("f1", null)])).toBeNull();
    expect(resolveAppliedCapFindingRef([])).toBeNull();
  });

  it("elige el hallazgo de menor tope, aunque aparezca después", () => {
    expect(resolveAppliedCapFindingRef([
      finding("z-informative", "informative_breach_accredited"),
      finding("a-absence", "no_notice_non_exempt_cookies"),
    ])).toBe("a-absence");
  });

  it("a igualdad de tope usa el orden alfabético de la referencia, sea cual sea el orden de entrada", () => {
    const first = [finding("b-finding", "informative_breach_accredited"), finding("a-finding", "informative_breach_accredited")];
    expect(resolveAppliedCapFindingRef(first)).toBe("a-finding");
    expect(resolveAppliedCapFindingRef([...first].reverse())).toBe("a-finding");
  });
});

describe("buildPublicAuditV2PublishedScoreV3", () => {
  const publish = (source: PublicAuditV2ScoreV3Source) => {
    const input = buildPublicAuditV2ScoreV3Input(source);
    return buildPublicAuditV2PublishedScoreV3(assessPublicAuditScoreV3(input), input);
  };
  const base: PublicAuditV2ScoreV3Source = {
    essentialObservation: "complete",
    dimensions: { privacy: scored(100), legal: scored(100), performance: scored(100) },
    consentStage: "applicable",
    nonExemptCookiesBeforeChoice: false,
    activeFindings: [],
  };

  it("sin tope publica appliedCapFindingRef null y las cifras del catálogo", () => {
    expect(publish(base)).toEqual({
      score: 100,
      unavailableReason: null,
      appliedCap: null,
      coverage: 100,
      completeness: "complete",
      provisional: false,
      resolvedChecks: 5,
      totalChecks: 5,
      appliedCapFindingRef: null,
    });
  });

  it("con tope publica la referencia del hallazgo que lo origina", () => {
    const published = publish({ ...base, activeFindings: [
      finding("informative", "informative_breach_accredited"),
      finding("absence", "no_notice_non_exempt_cookies"),
    ] });
    expect(published).toMatchObject({ appliedCap: 39, score: 39, appliedCapFindingRef: "absence" });
  });

  it("rechaza publicar si el hallazgo elegido no coincide con el tope calculado", () => {
    const input = buildPublicAuditV2ScoreV3Input({ ...base, activeFindings: [finding("informative", "informative_breach_accredited")] });
    const result = { ...assessPublicAuditScoreV3(input), appliedCap: 39 };
    expect(() => buildPublicAuditV2PublishedScoreV3(result, input)).toThrow("public_audit_score_v3_cap_finding_mismatch");
  });
});
