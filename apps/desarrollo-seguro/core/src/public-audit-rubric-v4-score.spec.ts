import { describe, expect, it } from "vitest";
import {
  assessPublicAuditScoreV4,
  isRankableScoreV4,
  PUBLIC_AUDIT_RUBRIC_V4,
  RUBRIC_V4_WEIGHTS,
  type DimensionStateV4,
  type ScoreInputV4,
} from "./public-audit-rubric-v4-score.js";

const scored = (score: number): DimensionStateV4 => ({ status: "scored", score });
const NOT_EVALUATED: DimensionStateV4 = { status: "not_evaluated" };
const NOT_APPLICABLE: DimensionStateV4 = { status: "not_applicable" };

function input(overrides: Partial<ScoreInputV4> & Pick<ScoreInputV4, "dimensions">): ScoreInputV4 {
  return {
    essentialObservation: "complete",
    stages: [],
    activeFindings: [],
    ...overrides,
  };
}

describe("public-audit-rubric-v4 - versión y pesos", () => {
  it("usa la versión nueva con pesos fijos 45/45/10 (suma 100), sin tabla por rendimiento", () => {
    expect(PUBLIC_AUDIT_RUBRIC_V4).toBe("public-audit-rubric-v4");
    expect(RUBRIC_V4_WEIGHTS).toEqual({ privacy: 45, legal: 45, performance: 10 });
  });
});

describe("P1. Cobertura por pesos y no por número de comprobaciones", () => {
  it("E2: privacidad y rendimiento evaluados, legal no evaluada → cobertura 55 por pesos y nota 84 provisional", () => {
    const result = assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(80), legal: NOT_EVALUATED, performance: scored(100) },
    }));
    expect(result.coverage).toBe(55);
    expect(result.score).toBe(84);
    expect(result.provisional).toBe(true);
    expect(result.appliedCap).toBeNull();
  });
});

describe("P2. «No aplica» fuera de numerador y denominador", () => {
  it("E3: legal no aplica → cobertura 100, nota 76 y sin provisionalidad", () => {
    const result = assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(80), legal: NOT_APPLICABLE, performance: scored(60) },
    }));
    expect(result.coverage).toBe(100);
    expect(result.score).toBe(76);
    expect(result.provisional).toBe(false);
  });
});

describe("P3. Umbral de cobertura del 50 %", () => {
  it("E4: cobertura 45 (< 50) → sin nota con motivo coverage_below_minimum", () => {
    const result = assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(80), legal: NOT_EVALUATED, performance: NOT_EVALUATED },
    }));
    expect(result.coverage).toBe(45);
    expect(result.score).toBeNull();
    expect(result.unavailableReason).toBe("coverage_below_minimum");
    expect(result.provisional).toBe(false);
  });

  it("sin dimensiones aplicables la cobertura es 0 y no hay nota", () => {
    const result = assessPublicAuditScoreV4(input({
      dimensions: { privacy: NOT_APPLICABLE, legal: NOT_APPLICABLE, performance: NOT_APPLICABLE },
    }));
    expect(result.coverage).toBe(0);
    expect(result.score).toBeNull();
    expect(result.unavailableReason).toBe("coverage_below_minimum");
  });
});

describe("P4. Orden: excluir no evaluadas, renormalizar, redondear una vez y luego topes", () => {
  it("E1: 50/100/90 con pesos 45/45/10 → 76,5 redondeado (mitad hacia arriba) a 77", () => {
    const result = assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(50), legal: scored(100), performance: scored(90) },
    }));
    expect(result.score).toBe(77);
    expect(result.coverage).toBe(100);
    expect(result.provisional).toBe(false);
  });

  it("E5: renormalización sin legal → (45·80 + 10·60)/55 = 76,4 → 76, provisional", () => {
    const result = assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(80), legal: NOT_EVALUATED, performance: scored(60) },
    }));
    expect(result.score).toBe(76);
    expect(result.provisional).toBe(true);
  });

  it("E6: el tope 39 gana al 50 y el tope se aplica después del redondeo", () => {
    const result = assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(50), legal: scored(100), performance: scored(90) },
      activeFindings: [
        { findingRef: "tls", capReason: "tls_certificate_expired" },
        { findingRef: "cookies", capReason: "no_notice_non_exempt_cookies" },
      ],
    }));
    expect(result.score).toBe(39);
    expect(result.appliedCap).toBe(39);
  });

  it("E6b: con solo el tope 50 la nota redondeada 77 queda en 50", () => {
    const result = assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(50), legal: scored(100), performance: scored(90) },
      activeFindings: [{ findingRef: "tls", capReason: "tls_certificate_expired" }],
    }));
    expect(result.score).toBe(50);
    expect(result.appliedCap).toBe(50);
  });
});

describe("P5. Observación esencial incompleta", () => {
  it("E7: observación incompleta con cobertura 100 → cifra 78 provisional", () => {
    const result = assessPublicAuditScoreV4(input({
      essentialObservation: "incomplete",
      dimensions: { privacy: scored(80), legal: scored(80), performance: scored(60) },
    }));
    expect(result.score).toBe(78);
    expect(result.coverage).toBe(100);
    expect(result.provisional).toBe(true);
  });

  it("observación fallida → sin nota con motivo essential_observation_failed", () => {
    const result = assessPublicAuditScoreV4(input({
      essentialObservation: "failed",
      dimensions: { privacy: scored(80), legal: scored(80), performance: scored(60) },
    }));
    expect(result.score).toBeNull();
    expect(result.unavailableReason).toBe("essential_observation_failed");
  });
});

describe("P6. Provisional fuera de rankings", () => {
  it("una nota provisional no es rankeable", () => {
    const provisional = assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(80), legal: NOT_EVALUATED, performance: scored(60) },
    }));
    expect(isRankableScoreV4(provisional)).toBe(false);
  });

  it("una nota completa sí es rankeable; sin nota no", () => {
    const complete = assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(50), legal: scored(100), performance: scored(90) },
    }));
    const none = assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(80), legal: NOT_EVALUATED, performance: NOT_EVALUATED },
    }));
    expect(isRankableScoreV4(complete)).toBe(true);
    expect(isRankableScoreV4(none)).toBe(false);
  });
});

describe("P9. Consentimiento no observado no es hallazgo ni activa tope", () => {
  it("E8: legal no evaluada por consentimiento no observado → 76 provisional, sin tope", () => {
    const result = assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(80), legal: NOT_EVALUATED, performance: scored(60) },
      stages: [{ stageRef: "consent", state: "indeterminate" }],
      activeFindings: [{ findingRef: "consent-unobserved", capReason: null }],
    }));
    expect(result.score).toBe(76);
    expect(result.appliedCap).toBeNull();
    expect(result.provisional).toBe(true);
  });

  it("E8b: con un tope TLS acreditado a la vez, prevalece el tope: min(76, 50) = 50", () => {
    const result = assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(80), legal: NOT_EVALUATED, performance: scored(60) },
      activeFindings: [
        { findingRef: "consent-unobserved", capReason: null },
        { findingRef: "tls", capReason: "tls_certificate_expired" },
      ],
    }));
    expect(result.score).toBe(50);
    expect(result.appliedCap).toBe(50);
  });
});

describe("validación de entrada", () => {
  it("rechaza una puntuación fuera de 0-100", () => {
    expect(() => assessPublicAuditScoreV4(input({
      dimensions: { privacy: scored(101), legal: scored(100), performance: scored(90) },
    }))).toThrow("public_audit_score_v4_invalid_input");
  });
});
