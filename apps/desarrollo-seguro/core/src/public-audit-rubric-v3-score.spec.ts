import { describe, expect, it } from "vitest";
import {
  assessPublicAuditScoreV3,
  type ActiveFinding,
  type DimensionState,
  type ScoreInput,
  type ScoreWeightTable,
  type StageInput,
} from "./public-audit-rubric-v3-score.js";

// Pesos decididos en la spec («Nota final», 2026-12-22): base para cobertura y nota normal; tabla baja para la nota.
const WEIGHTS: ScoreWeightTable = {
  base: { privacy: 45, legal: 45, performance: 10 },
  lowPerformance: {
    threshold: 80,
    weights: { privacy: 40, legal: 40, performance: 20 },
  },
};

const scored = (score: number): DimensionState => ({ status: "scored", score });
const NOT_APPLICABLE: DimensionState = { status: "not_applicable" };
const NOT_EVALUATED: DimensionState = { status: "not_evaluated" };

const STAGES_COMPLETE: StageInput[] = [
  { stageRef: "consent-before", state: "applicable" },
  { stageRef: "consent-after", state: "not_applicable" },
];

function input(overrides: Partial<ScoreInput> = {}): ScoreInput {
  return {
    essentialObservation: "complete",
    dimensions: { privacy: scored(100), legal: scored(100), performance: scored(100) },
    stages: STAGES_COMPLETE,
    activeFindings: [],
    weights: WEIGHTS,
    ...overrides,
  };
}

const finding = (findingRef: string, capReason: ActiveFinding["capReason"]): ActiveFinding => ({
  findingRef,
  capReason,
});

describe("assessPublicAuditScoreV3 - media de dimensiones", () => {
  it("reproduce el ejemplo de la spec: privacidad 50, legal 100, rendimiento 70 da 74", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(50), legal: scored(100), performance: scored(70) },
    }));
    expect(result).toMatchObject({ score: 74, appliedCap: null, coverage: 100, completeness: "complete" });
  });

  it("usa peso 10 para rendimiento en 80 exacto (75,5 redondea a 76)", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(50), legal: scored(100), performance: scored(80) },
    }));
    expect(result.score).toBe(76);
  });

  it("usa peso 20 para rendimiento justo por debajo de 80", () => {
    const low = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(50), legal: scored(100), performance: scored(79) },
    }));
    // (40*50 + 40*100 + 20*79) / 100 = 7580 / 100 = 75,8 -> 76 (con peso 10 daría 75)
    expect(low.score).toBe(76);
  });

  it("redondea a entero con mitad hacia arriba", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(0), legal: scored(1), performance: NOT_EVALUATED },
    }));
    // 45 / 90 = 0,5 -> 1
    expect(result.score).toBe(1);
  });

  it("con una sola dimensión puntuada de 45 de peso (45 %) no hay nota; con 55 % la nota es la media de lo puntuado", () => {
    const only = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(60), legal: NOT_EVALUATED, performance: NOT_EVALUATED },
    }));
    expect(only).toMatchObject({ score: null, unavailableReason: "no_evaluable_dimensions", coverage: 45 });
    const withPerformance = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(60), legal: NOT_EVALUATED, performance: scored(60) },
    }));
    expect(withPerformance.score).toBe(60);
  });

  it("excluye «no aplica» del cálculo sin premiar ni penalizar", () => {
    const withNotApplicable = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(50), legal: NOT_APPLICABLE, performance: scored(70) },
    }));
    const withoutLegal = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(50), legal: NOT_EVALUATED, performance: scored(70) },
    }));
    // Rendimiento 70 (bajo): tabla 40/40/20. (40*50 + 20*70) / 60 = 56,67 -> 57
    expect(withNotApplicable.score).toBe(57);
    expect(withNotApplicable.coverage).toBe(100);
    // «no aplica» cuenta como evaluada (cobertura 100); «no evaluada» no (cobertura 55).
    expect(withoutLegal.score).toBe(57);
    expect(withoutLegal.coverage).toBe(55);
  });

  it("una dimensión no evaluada no entra en la media y reduce la cobertura", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(50), legal: scored(100), performance: NOT_EVALUATED },
    }));
    // (45*50 + 45*100) / 90 = 75
    expect(result).toMatchObject({ score: 75, coverage: 90, sealAllowed: false, provisional: false });
  });

  it("sin dimensiones evaluables no hay nota", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: NOT_EVALUATED, legal: NOT_APPLICABLE, performance: NOT_EVALUATED },
    }));
    expect(result).toMatchObject({
      score: null,
      unavailableReason: "no_evaluable_dimensions",
      coverage: 45,
      sealAllowed: false,
    });
  });

  it("con todas las dimensiones «no aplica» no hay nota y la cobertura es 100", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: NOT_APPLICABLE, legal: NOT_APPLICABLE, performance: NOT_APPLICABLE },
    }));
    expect(result).toMatchObject({ score: null, unavailableReason: "no_evaluable_dimensions", coverage: 100 });
    expect(result.sealAllowed).toBe(false);
  });

  it("una dimensión de 0 cuenta como puntuada y no se confunde con no evaluada", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(0), legal: scored(0), performance: scored(0) },
    }));
    expect(result).toMatchObject({ score: 0, coverage: 100, sealAllowed: true });
  });
});

describe("assessPublicAuditScoreV3 - nota no disponible", () => {
  it.each(["incomplete", "failed"] as const)(
    "observación esencial %s deja la nota en null con motivo",
    (essentialObservation) => {
      const result = assessPublicAuditScoreV3(input({ essentialObservation }));
      expect(result).toMatchObject({
        score: null,
        unavailableReason: "essential_observation_incomplete",
        sealAllowed: false,
      });
    },
  );

  it("observación incompleta prevalece sobre la falta de dimensiones", () => {
    const result = assessPublicAuditScoreV3(input({
      essentialObservation: "incomplete",
      dimensions: { privacy: NOT_EVALUATED, legal: NOT_EVALUATED, performance: NOT_EVALUATED },
    }));
    expect(result.unavailableReason).toBe("essential_observation_incomplete");
  });
});

describe("assessPublicAuditScoreV3 - topes", () => {
  it("sin hallazgos que limiten, el tope es null y la nota no cambia", () => {
    const result = assessPublicAuditScoreV3(input({
      activeFindings: [finding("candidate-1", null)],
      dimensions: { privacy: scored(30), legal: scored(30), performance: scored(30) },
    }));
    expect(result).toMatchObject({ score: 30, appliedCap: null });
  });

  it.each([
    ["no_notice_non_exempt_cookies", 39],
    ["non_exempt_installation_visible_or_indeterminate", 50],
    ["informative_breach_accredited", 50],
    ["tls_certificate_expired", 50],
    ["https_redirect_missing", 50],
  ] as const)("el motivo %s limita la nota a %i", (capReason, cap) => {
    const result = assessPublicAuditScoreV3(input({
      activeFindings: [finding("f1", capReason)],
    }));
    expect(result).toMatchObject({ score: cap, appliedCap: cap });
  });

  it("el tope no baja una nota ya inferior", () => {
    const result = assessPublicAuditScoreV3(input({
      activeFindings: [finding("f1", "informative_breach_accredited")],
      dimensions: { privacy: scored(20), legal: scored(20), performance: scored(20) },
    }));
    expect(result).toMatchObject({ score: 20, appliedCap: 50 });
  });

  it("con varios topes se aplica el más bajo (39 gana a 50)", () => {
    const result = assessPublicAuditScoreV3(input({
      activeFindings: [
        finding("f1", "informative_breach_accredited"),
        finding("f2", "no_notice_non_exempt_cookies"),
        finding("f3", "tls_certificate_expired"),
      ],
    }));
    expect(result).toMatchObject({ score: 39, appliedCap: 39 });
  });

  it("dos hallazgos con el mismo tope no suman restricciones: el mínimo es 50", () => {
    const result = assessPublicAuditScoreV3(input({
      activeFindings: [
        finding("f1", "informative_breach_accredited"),
        finding("f2", "non_exempt_installation_visible_or_indeterminate"),
      ],
    }));
    expect(result).toMatchObject({ score: 50, appliedCap: 50 });
  });

  it("un hallazgo sin tope no anula el tope de otro hallazgo activo", () => {
    const result = assessPublicAuditScoreV3(input({
      activeFindings: [finding("candidate", null), finding("f1", "no_notice_non_exempt_cookies")],
    }));
    expect(result).toMatchObject({ score: 39, appliedCap: 39 });
  });

  it("el tope limita la nota pero no altera la cobertura ni las dimensiones", () => {
    const result = assessPublicAuditScoreV3(input({
      activeFindings: [finding("f1", "no_notice_non_exempt_cookies")],
    }));
    expect(result.coverage).toBe(100);
    expect(result.score).toBe(39);
  });

  it("el tope se aplica también a la nota ya provisional", () => {
    const result = assessPublicAuditScoreV3(input({
      activeFindings: [finding("f1", "informative_breach_accredited")],
      stages: [{ stageRef: "consent-before", state: "indeterminate" }],
    }));
    expect(result).toMatchObject({ score: 50, provisional: true, completeness: "partial" });
  });

  it("un tope no convierte una nota no disponible en nota", () => {
    const result = assessPublicAuditScoreV3(input({
      essentialObservation: "failed",
      activeFindings: [finding("f1", "no_notice_non_exempt_cookies")],
    }));
    expect(result).toMatchObject({ score: null, appliedCap: 39, sealAllowed: false });
  });
});

describe("assessPublicAuditScoreV3 - completitud y provisionalidad", () => {
  it("100/100 con comprobaciones indeterminadas no es completo ni admite sello", () => {
    const result = assessPublicAuditScoreV3(input({
      stages: [
        { stageRef: "consent-before", state: "indeterminate" },
        { stageRef: "consent-after", state: "applicable" },
      ],
    }));
    expect(result).toMatchObject({
      score: 100,
      completeness: "partial",
      provisional: true,
      sealAllowed: false,
      coverage: 100,
    });
  });

  it("«no aplica» en etapas no convierte la evaluación en parcial", () => {
    const result = assessPublicAuditScoreV3(input({
      stages: [{ stageRef: "consent-after", state: "not_applicable" }],
    }));
    expect(result).toMatchObject({ completeness: "complete", provisional: false, sealAllowed: true });
  });

  it("sin etapas la evaluación es completa", () => {
    const result = assessPublicAuditScoreV3(input({ stages: [] }));
    expect(result).toMatchObject({ completeness: "complete", sealAllowed: true });
  });

  it("una comprobación indeterminada no provisionaliza una nota que no existe", () => {
    const result = assessPublicAuditScoreV3(input({
      essentialObservation: "incomplete",
      stages: [{ stageRef: "consent-before", state: "indeterminate" }],
    }));
    expect(result).toMatchObject({ score: null, completeness: "partial", provisional: false, sealAllowed: false });
  });

  it("la cobertura parcial impide el sello aunque la evaluación sea completa", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(100), legal: scored(100), performance: NOT_EVALUATED },
    }));
    expect(result).toMatchObject({ score: 100, coverage: 90, completeness: "complete", sealAllowed: false });
  });

  it("solo una evaluación completa con todas las dimensiones evaluadas admite sello", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(90), legal: scored(90), performance: scored(90) },
      activeFindings: [finding("candidate", null)],
    }));
    expect(result).toMatchObject({ score: 90, sealAllowed: true, provisional: false });
  });
});

describe("assessPublicAuditScoreV3 - cobertura", () => {
  it.each([
    [{ privacy: scored(1), legal: scored(1), performance: scored(1) }, 100],
    [{ privacy: scored(1), legal: scored(1), performance: NOT_EVALUATED }, 90],
    [{ privacy: scored(1), legal: NOT_APPLICABLE, performance: NOT_EVALUATED }, 90],
    [{ privacy: scored(1), legal: NOT_EVALUATED, performance: NOT_APPLICABLE }, 55],
    [{ privacy: NOT_EVALUATED, legal: NOT_EVALUATED, performance: scored(1) }, 10],
    [{ privacy: NOT_APPLICABLE, legal: NOT_APPLICABLE, performance: NOT_EVALUATED }, 90],
  ] as const)("calcula el peso base evaluado de %j", (dimensions, coverage) => {
    expect(assessPublicAuditScoreV3(input({ dimensions: { ...dimensions } })).coverage).toBe(coverage);
  });

  it("con rendimiento bajo la cobertura usa la tabla base 45/45/10 y la nota usa 40/40/20", () => {
    // Solo privacidad (50) y rendimiento bajo (70) evaluados: nota (40*50 + 20*70)/60 = 56,67 -> 57;
    // cobertura = (45 de privacidad + 10 de rendimiento) sobre 100 = 55 (con la tabla baja daría 60).
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(50), legal: NOT_EVALUATED, performance: scored(70) },
    }));
    expect(result).toMatchObject({ score: 57, coverage: 55 });
  });

  it("la cobertura usa pesos base aunque el rendimiento baje el peso efectivo", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(50), legal: scored(50), performance: scored(10) },
    }));
    expect(result.coverage).toBe(100);
  });
});

describe("assessPublicAuditScoreV3 - validación de entrada", () => {
  it("rechaza hallazgos activos con la misma referencia", () => {
    expect(() => assessPublicAuditScoreV3(input({
      activeFindings: [finding("f1", null), finding("f1", null)],
    }))).toThrow("public_audit_score_v3_invalid_input");
  });

  it("rechaza etapas con la misma referencia", () => {
    expect(() => assessPublicAuditScoreV3(input({
      stages: [{ stageRef: "a", state: "applicable" }, { stageRef: "a", state: "applicable" }],
    }))).toThrow("public_audit_score_v3_invalid_input");
  });

  it.each([Number.NaN, -1, 101, Number.POSITIVE_INFINITY])("rechaza una puntuación de dimensión inválida (%s)", (score) => {
    expect(() => assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(score), legal: scored(1), performance: scored(1) },
    }))).toThrow("public_audit_score_v3_invalid_input");
  });

  it("rechaza un motivo de tope fuera del catálogo", () => {
    expect(() => assessPublicAuditScoreV3(input({
      activeFindings: [finding("f1", "inventado" as never)],
    }))).toThrow("public_audit_score_v3_invalid_input");
  });

  it("rechaza pesos no positivos", () => {
    expect(() => assessPublicAuditScoreV3(input({
      weights: { ...WEIGHTS, base: { privacy: 0, legal: 45, performance: 10 } },
    }))).toThrow("public_audit_score_v3_invalid_input");
  });

  it("rechaza un peso no positivo en la tabla de rendimiento bajo", () => {
    expect(() => assessPublicAuditScoreV3(input({
      weights: { ...WEIGHTS, lowPerformance: { threshold: 80, weights: { privacy: 40, legal: 40, performance: 0 } } },
    }))).toThrow("public_audit_score_v3_invalid_input");
  });

  it("no muta la entrada", () => {
    const value = input({ activeFindings: [finding("f1", "no_notice_non_exempt_cookies")] });
    const snapshot = JSON.stringify(value);
    assessPublicAuditScoreV3(value);
    expect(JSON.stringify(value)).toBe(snapshot);
  });
});

describe("completitud con una dimensión no evaluada (documenta el comportamiento actual; no se cambia)", () => {
  // La completitud solo depende de las etapas: una dimensión «no evaluada» no la vuelve «partial». Lo que sí impide el sello
  // es que no todas las dimensiones estén evaluadas (`sealAllowed`).
  it("una dimensión no evaluada con etapas resueltas: completeness complete, sin sello y sin provisionalidad", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(50), legal: scored(100), performance: NOT_EVALUATED },
      stages: STAGES_COMPLETE,
    }));
    expect(result).toMatchObject({ score: 75, completeness: "complete", provisional: false, sealAllowed: false });
  });

  it("una dimensión no evaluada más una etapa indeterminada: completeness partial y nota provisional", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(50), legal: scored(100), performance: NOT_EVALUATED },
      stages: [{ stageRef: "consent-before", state: "indeterminate" }],
    }));
    expect(result).toMatchObject({ score: 75, completeness: "partial", provisional: true, sealAllowed: false });
  });

  it("todas las dimensiones no evaluadas: sin nota, completeness complete y sin sello (la falta de nota no la cambia)", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: NOT_EVALUATED, legal: NOT_EVALUATED, performance: NOT_EVALUATED },
    }));
    expect(result).toMatchObject({
      score: null,
      unavailableReason: "no_evaluable_dimensions",
      completeness: "complete",
      provisional: false,
      sealAllowed: false,
    });
  });
});

describe("cobertura mínima del 50 % (dictamen 40 P3)", () => {
  it("con solo rendimiento evaluado (10 % del peso) no hay nota, aunque esa dimensión esté puntuada", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: NOT_EVALUATED, legal: NOT_EVALUATED, performance: scored(100) },
    }));
    expect(result).toMatchObject({ score: null, unavailableReason: "no_evaluable_dimensions", coverage: 10, sealAllowed: false });
  });

  it("con una dimensión de 45 y rendimiento (55 %) sí hay nota", () => {
    const result = assessPublicAuditScoreV3(input({
      dimensions: { privacy: scored(100), legal: NOT_EVALUATED, performance: scored(80) },
    }));
    expect(result).toMatchObject({ unavailableReason: null, coverage: 55 });
    expect(typeof result.score).toBe("number");
  });
});
