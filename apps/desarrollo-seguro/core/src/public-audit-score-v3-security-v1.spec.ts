import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS,
  PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS_VERSION,
  assessPublicAuditScoreV3WithSecurity,
  type SecurityScoreV3DimensionState,
  type SecurityScoreV3Input,
} from "./public-audit-score-v3-security-v1.js";

const scored = (score: number, evaluatedControls = 1, totalControls = 1): SecurityScoreV3DimensionState =>
  ({ status: "scored", score, evaluatedControls, totalControls });
const NOT_APPLICABLE = { status: "not_applicable" } as const;
const NOT_EVALUATED = { status: "not_evaluated" } as const;

function input(overrides: Partial<SecurityScoreV3Input["dimensions"]>, extra: Partial<SecurityScoreV3Input> = {}): SecurityScoreV3Input {
  return {
    essentialObservation: "complete",
    capReasons: [],
    ...extra,
    dimensions: {
      privacy: scored(80),
      legal: scored(80),
      performance: scored(70),
      security: scored(80, 6, 6),
      ...overrides,
    },
  };
}

describe("nota V3 con Seguridad (SEC4W-1)", () => {
  it("pesos fijos 35/35/10/20 y versión propia; no dependen del rendimiento", () => {
    expect(PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS_VERSION).toBe("public-audit-score-v3-security-weights-v1");
    expect(PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS).toEqual({ privacy: 35, legal: 35, performance: 10, security: 20 });
  });

  it("rendimiento de 70 no duplica su peso: nota 79 con todos los pesos base", () => {
    // (35·80 + 35·80 + 10·70 + 20·80) / 100 = 79
    expect(assessPublicAuditScoreV3WithSecurity(input({})).score).toBe(79);
  });

  it("seguridad con 4 de 6 controles: peso efectivo 20·4/6 y renormalización (nota 75)", () => {
    // w′ = 13,33 para seguridad; N = (2800 + 2800 + 700 + 13,33·50) / (35 + 35 + 10 + 13,33) = 74,64 → 75
    const result = assessPublicAuditScoreV3WithSecurity(input({ security: scored(50, 4, 6) }));
    expect(result.score).toBe(75);
    expect(result.provisional).toBe(true);
  });

  it("privacidad no evaluada: sale del denominador, informe provisional y sin 0", () => {
    // (35·80 + 10·70 + 20·80) / 65 = 78,46 → 78
    const result = assessPublicAuditScoreV3WithSecurity(input({ privacy: NOT_EVALUATED }));
    expect(result.score).toBe(78);
    expect(result.provisional).toBe(true);
    expect(result.sealAllowed).toBe(false);
  });

  it("legal no aplica: fuera del denominador y el informe no es provisional", () => {
    const result = assessPublicAuditScoreV3WithSecurity(input({ legal: NOT_APPLICABLE }));
    expect(result.score).toBe(78);
    expect(result.provisional).toBe(false);
    expect(result.sealAllowed).toBe(true);
  });

  it("seguridad con menos del 50 % de controles evaluados: no puntúa y el informe es provisional", () => {
    // seguridad 3/6 = 50 %: sí puntúa en el límite; 2/6 no. Con 2/6 queda fuera: (35·80 + 35·80 + 10·70) / 80 = 78,75 → 79
    const result = assessPublicAuditScoreV3WithSecurity(input({ security: scored(10, 2, 6) }));
    expect(result.score).toBe(79);
    expect(result.provisional).toBe(true);
  });

  it("observación esencial incompleta: sin nota", () => {
    const result = assessPublicAuditScoreV3WithSecurity(input({}, { essentialObservation: "incomplete" }));
    expect(result.score).toBeNull();
    expect(result.unavailableReason).toBe("essential_observation_incomplete");
  });

  it("ninguna dimensión puntuada: sin nota", () => {
    const result = assessPublicAuditScoreV3WithSecurity({
      essentialObservation: "complete",
      capReasons: [],
      dimensions: { privacy: NOT_EVALUATED, legal: NOT_APPLICABLE, performance: NOT_EVALUATED, security: NOT_EVALUATED },
    });
    expect(result.score).toBeNull();
    expect(result.unavailableReason).toBe("no_evaluable_dimensions");
  });

  it("dos topes concurrentes se aplican una sola vez: el menor, no la suma", () => {
    const result = assessPublicAuditScoreV3WithSecurity(
      input({}, { capReasons: ["tls_certificate_expired", "https_redirect_missing"] }),
    );
    expect(result.score).toBe(50);
    expect(result.appliedCap).toBe(50);
  });

  it("entradas inválidas fallan con error explícito, sin valores por defecto", () => {
    expect(() => assessPublicAuditScoreV3WithSecurity(input({ security: scored(80, 0, 6) }))).toThrow(
      "public_audit_score_v3_security_invalid_input",
    );
    expect(() => assessPublicAuditScoreV3WithSecurity(input({ security: scored(80, 7, 6) }))).toThrow(
      "public_audit_score_v3_security_invalid_input",
    );
    expect(() => assessPublicAuditScoreV3WithSecurity(input({ privacy: scored(80, 1, 0) }))).toThrow(
      "public_audit_score_v3_security_invalid_input",
    );
  });
});
