import { describe, expect, it } from "vitest";
import { parseOptionalPublishedScoreV3V2 } from "@desarrolloseguro/core/public-audit-published-score-v3-v2";
import type { ActiveFinding, DimensionState } from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import {
  publishPublicAuditScoreV3Security,
  resolvePublicAuditV3SecurityScoreEnabled,
  securityDimensionStateOf,
  type PublicAuditV3SecurityProducerInput,
} from "./public-audit-v3-security-producer.js";

const scored = (score: number): DimensionState => ({ status: "scored", score });
const DIMENSIONS = { privacy: scored(80), legal: scored(80), performance: scored(70) };
const SECURITY_COMPLETE = { status: "scored", score: 80, evaluatedControls: 6, totalControls: 6 } as const;

const ALL_CONTROLS = { P1: true, P2: true, P3: true, P4: true, L1: true, L2: true, L3: true } as const;

function input(overrides: Partial<PublicAuditV3SecurityProducerInput> = {}): PublicAuditV3SecurityProducerInput {
  return {
    essentialObservation: "complete",
    dimensions: DIMENSIONS,
    security: SECURITY_COMPLETE,
    activeFindings: [],
    securityTlsCapApplies: false,
    controls: ALL_CONTROLS,
    ...overrides,
  };
}

describe("pesos por control (dictamen 37, punto 1)", () => {
  it("privacidad con 2 de 4 controles medidos pesa 17,5: nota 79 y provisional", () => {
    // (17,5·80 + 35·80 + 10·70 + 20·80) / 82,5 = 78,79 → 79; cobertura 82,5 % → 83 (redondeo de .5 hacia arriba)
    const published = publishPublicAuditScoreV3Security(input({
      controls: { ...ALL_CONTROLS, P2: false, P4: false },
    }));
    expect(published).toMatchObject({
      score: 79, coverage: 83, completeness: "partial", provisional: true, resolvedChecks: 3, totalChecks: 4,
    });
  });

  it("privacidad puntuada sin ningún control medido no es una puntuación: no evaluada y provisional", () => {
    // Sin privacidad: (35·80 + 10·70 + 20·80) / 65 = 5100 / 65 = 78,46 → 78
    const published = publishPublicAuditScoreV3Security(input({
      controls: { ...ALL_CONTROLS, P1: false, P2: false, P3: false, P4: false },
    }));
    expect(published).toMatchObject({ score: 78, provisional: true, resolvedChecks: 3 });
  });

  it("con todos los controles medidos, la nota es la misma que sin desglose por control", () => {
    expect(publishPublicAuditScoreV3Security(input())).toMatchObject({ score: 79, coverage: 100, provisional: false });
  });
});

describe("productor V3 con Seguridad (bandera apagada por defecto)", () => {
  it("la bandera ausente o «false» apaga el productor; un valor no reconocido aborta", () => {
    expect(resolvePublicAuditV3SecurityScoreEnabled({})).toBe(false);
    expect(resolvePublicAuditV3SecurityScoreEnabled({ DS_PUBLIC_AUDIT_V3_SECURITY_SCORE_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV3SecurityScoreEnabled({ DS_PUBLIC_AUDIT_V3_SECURITY_SCORE_ENABLED: "true" })).toBe(true);
    expect(() => resolvePublicAuditV3SecurityScoreEnabled({ DS_PUBLIC_AUDIT_V3_SECURITY_SCORE_ENABLED: "1" }))
      .toThrow("public_audit_v3_security_score_flag_invalid");
  });

  it("evaluación completa: nota 79 con pesos 35/35/10/20 y el parser del informe la acepta", () => {
    // (35·80 + 35·80 + 10·70 + 20·80) / 100 = 79
    const published = publishPublicAuditScoreV3Security(input());
    expect(published).toEqual({
      score: 79, unavailableReason: null, appliedCap: null, coverage: 100, completeness: "complete",
      provisional: false, resolvedChecks: 4, totalChecks: 4, appliedCapFindingRef: null,
    });
    expect(parseOptionalPublishedScoreV3V2({ scoreV3: structuredClone(published) }, [])).toEqual({ scoreV3: published });
  });

  it("seguridad no evaluada: nota provisional con cobertura 80 % y una comprobación sin resolver", () => {
    // Sin Seguridad: (35·80 + 35·80 + 10·70) / 80 = 78,75 → 79
    const published = publishPublicAuditScoreV3Security(input({ security: { status: "not_evaluated" } }));
    expect(published).toMatchObject({
      score: 79, coverage: 80, completeness: "partial", provisional: true, resolvedChecks: 3, totalChecks: 4,
    });
  });

  it("seguridad con menos del 50 % de controles evaluados se trata como no evaluada", () => {
    const published = publishPublicAuditScoreV3Security(input({
      security: { status: "scored", score: 10, evaluatedControls: 2, totalControls: 6 },
    }));
    expect(published).toMatchObject({ score: 79, provisional: true, resolvedChecks: 3 });
  });

  it("tope TLS de 50 aplicado una vez, con la referencia del hallazgo, y el parser lo acepta", () => {
    const findings: ActiveFinding[] = [{ findingRef: "f-tls", capReason: "tls_certificate_expired" }];
    const published = publishPublicAuditScoreV3Security(input({ activeFindings: findings, securityTlsCapApplies: true }));
    expect(published).toMatchObject({ score: 50, appliedCap: 50, appliedCapFindingRef: "f-tls" });
    expect(parseOptionalPublishedScoreV3V2(
      { scoreV3: structuredClone(published) },
      [{ findingId: "f-tls", status: "accredited" }],
    )).toEqual({ scoreV3: published });
  });

  it("con Seguridad evaluada, el tope TLS del hallazgo solo se aplica si el módulo confirma exposición efectiva", () => {
    // Sin exposición efectiva (dictamen 34, E3) el hallazgo TLS no limita la nota: 79, sin tope ni referencia.
    const findings: ActiveFinding[] = [{ findingRef: "f-tls", capReason: "tls_certificate_expired" }];
    expect(publishPublicAuditScoreV3Security(input({ activeFindings: findings, securityTlsCapApplies: false })))
      .toMatchObject({ score: 79, appliedCap: null, appliedCapFindingRef: null });
  });

  it("sin Seguridad evaluada, el tope TLS del hallazgo se mantiene como antes", () => {
    const findings: ActiveFinding[] = [{ findingRef: "f-tls", capReason: "tls_certificate_expired" }];
    expect(publishPublicAuditScoreV3Security(input({
      activeFindings: findings, security: { status: "not_evaluated" }, securityTlsCapApplies: null,
    }))).toMatchObject({ score: 50, appliedCap: 50, appliedCapFindingRef: "f-tls", provisional: true });
  });

  it("con Seguridad evaluada, la comprobación TLS sin confirmar es un error de entrada", () => {
    expect(() => publishPublicAuditScoreV3Security(input({ securityTlsCapApplies: null })))
      .toThrow("public_audit_v3_security_tls_cap_unknown");
  });

  it("C6 no medida: Seguridad con 5 de 6 controles deja la nota provisional y la comprobación sin resolver", () => {
    const published = publishPublicAuditScoreV3Security(input({
      security: { status: "scored", score: 80, evaluatedControls: 5, totalControls: 6 },
    }));
    expect(published).toMatchObject({ score: 79, provisional: true, completeness: "partial", resolvedChecks: 3, totalChecks: 4 });
  });

  it("observación esencial incompleta: sin nota y con motivo", () => {
    const published = publishPublicAuditScoreV3Security(input({ essentialObservation: "incomplete" }));
    expect(published).toMatchObject({
      score: null, unavailableReason: "essential_observation_incomplete", provisional: false, resolvedChecks: 4, totalChecks: 4,
    });
  });

  it("traduce el resultado de Seguridad de la dimensión a su estado; sin medición, no evaluada", () => {
    expect(securityDimensionStateOf({ evaluation: "scored", score: 80, measured: 6, applicable: 6 }))
      .toEqual({ status: "scored", score: 80, evaluatedControls: 6, totalControls: 6 });
    expect(securityDimensionStateOf({ evaluation: "not_applicable", score: null, measured: 0, applicable: 0 }))
      .toEqual({ status: "not_applicable" });
    expect(securityDimensionStateOf({ evaluation: "disabled", score: null, measured: 0, applicable: 6 }))
      .toEqual({ status: "not_evaluated" });
    expect(securityDimensionStateOf({ evaluation: "scored", score: null, measured: 0, applicable: 6 }))
      .toEqual({ status: "not_evaluated" });
  });
});
