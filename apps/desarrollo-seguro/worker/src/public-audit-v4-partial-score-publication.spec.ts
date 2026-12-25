import { describe, expect, it } from "vitest";
import { isRankableScoreV4, type DimensionStateV4 } from "@desarrolloseguro/core/public-audit-rubric-v4-score";
import {
  publishPublicAuditScoreV4,
  type PublicAuditScoreV4PublicationSource,
} from "./public-audit-v4-partial-score-publication.js";

const scored = (score: number): DimensionStateV4 => ({ status: "scored", score });
const NOT_EVALUATED: DimensionStateV4 = { status: "not_evaluated" };
const NOT_APPLICABLE: DimensionStateV4 = { status: "not_applicable" };
const STAGES_APPLICABLE: PublicAuditScoreV4PublicationSource["stages"] = [
  { stageRef: "consent_stage", state: "applicable" },
  { stageRef: "absence_notice_rule", state: "not_applicable" },
];

function source(
  dimensions: PublicAuditScoreV4PublicationSource["dimensions"],
  overrides: Partial<PublicAuditScoreV4PublicationSource> = {},
): PublicAuditScoreV4PublicationSource {
  return { dimensions, stages: STAGES_APPLICABLE, activeFindings: [], ...overrides };
}

const FULL = { privacy: scored(80), legal: scored(100), performance: scored(90), security: scored(80) } as const;

describe("publishPublicAuditScoreV4 - bloque scoreV4 desde las dimensiones", () => {
  it("con observación completa publica el bloque V4 con pesos fijos, N de M y sin provisionalidad", () => {
    const block = publishPublicAuditScoreV4({ essentialObservation: "complete", source: source(FULL) });
    // (35·80 + 35·100 + 10·90 + 20·80) / 100 = 88
    expect(block).toEqual({
      rubricVersion: "public-audit-rubric-v4",
      score: 88,
      unavailableReason: null,
      appliedCap: null,
      coverage: 100,
      provisional: false,
      resolvedChecks: 4,
      totalChecks: 4,
      appliedCapFindingRef: null,
      dimensions: FULL,
      methodologyEquivalence: "Metodología V3",
    });
  });

  it("sin fuente no inventa nota: cobertura 0 y motivo coverage_below_minimum", () => {
    const block = publishPublicAuditScoreV4({ essentialObservation: "complete" });
    expect(block.score).toBeNull();
    expect(block.unavailableReason).toBe("coverage_below_minimum");
    expect(block.coverage).toBe(0);
    expect(block.resolvedChecks).toBe(0);
    expect(block.provisional).toBe(false);
  });

  it("observación fallida sin nota con essential_observation_failed", () => {
    const block = publishPublicAuditScoreV4({ essentialObservation: "failed" });
    expect(block.score).toBeNull();
    expect(block.unavailableReason).toBe("essential_observation_failed");
  });

  it("legal no evaluada: nota con cifra provisional, cobertura por pesos y N de M", () => {
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source({ ...FULL, legal: NOT_EVALUATED }),
    });
    // cobertura 65 (35+10+20 de 100); nota (35·80 + 10·90 + 20·80)/65 = 5300/65 = 81,5 → 82
    expect(block.coverage).toBe(65);
    expect(block.score).toBe(82);
    expect(block.provisional).toBe(true);
    expect(block.resolvedChecks).toBe(3);
    expect(block.totalChecks).toBe(4);
  });

  it("observación incompleta con cobertura suficiente publica cifra provisional", () => {
    const block = publishPublicAuditScoreV4({ essentialObservation: "incomplete", source: source(FULL) });
    expect(block.score).toBe(88);
    expect(block.provisional).toBe(true);
    expect(block.unavailableReason).toBeNull();
  });

  it("cobertura inferior al 50 % no publica cifra aunque haya dimensiones puntuadas", () => {
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source({ privacy: scored(80), legal: NOT_EVALUATED, performance: NOT_EVALUATED, security: NOT_EVALUATED }),
    });
    expect(block.coverage).toBe(35);
    expect(block.score).toBeNull();
    expect(block.unavailableReason).toBe("coverage_below_minimum");
  });

  it("«No aplica» sale del numerador y del denominador y no vuelve provisional", () => {
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source({ ...FULL, legal: NOT_APPLICABLE }),
    });
    expect(block.coverage).toBe(100);
    expect(block.provisional).toBe(false);
  });

  it("tope 39 de un hallazgo acreditado: límite y referencia publicada", () => {
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source(FULL, { activeFindings: [{ findingRef: "finding-cookies", capReason: "no_notice_non_exempt_cookies" }] }),
    });
    expect(block.score).toBe(39);
    expect(block.appliedCap).toBe(39);
    expect(block.appliedCapFindingRef).toBe("finding-cookies");
  });

  it("entre dos topes gana el menor y se referencia ese hallazgo", () => {
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source(FULL, {
        activeFindings: [
          { findingRef: "finding-tls", capReason: "tls_certificate_expired" },
          { findingRef: "finding-cookies", capReason: "no_notice_non_exempt_cookies" },
        ],
      }),
    });
    expect(block.appliedCap).toBe(39);
    expect(block.appliedCapFindingRef).toBe("finding-cookies");
  });

  it("la redirección HTTP→HTTPS no limita la nota en la versión V4 (dictamen 31 §3)", () => {
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source(FULL, { activeFindings: [{ findingRef: "finding-http", capReason: "https_redirect_missing" }] }),
    });
    expect(block.appliedCap).toBeNull();
    expect(block.appliedCapFindingRef).toBeNull();
    expect(block.score).toBe(88);
  });

  it("una etapa indeterminada no activa tope y deja la nota provisional", () => {
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source(FULL, { stages: [{ stageRef: "consent_stage", state: "indeterminate" }, { stageRef: "absence_notice_rule", state: "not_applicable" }] }),
    });
    expect(block.appliedCap).toBeNull();
    expect(block.score).toBe(88);
    expect(block.provisional).toBe(true);
  });
});

describe("P1, P3. El umbral del 50 % usa pesos base 35/35/10/20, no el recuento N de M", () => {
  const STAGES_INDETERMINATE: PublicAuditScoreV4PublicationSource["stages"] = [
    { stageRef: "consent_stage", state: "indeterminate" },
    { stageRef: "absence_notice_rule", state: "indeterminate" },
  ];

  it("recuento 1 de 4 (25 %) pero peso 35 %: sin nota, porque el umbral se aplica al peso", () => {
    // Solo privacidad (35) evaluada; las etapas tienen peso 0 y no cuentan en N ni en M: 1 de 4.
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source({ privacy: scored(80), legal: NOT_EVALUATED, performance: NOT_EVALUATED, security: NOT_EVALUATED }),
    });
    expect(block.resolvedChecks).toBe(1);
    expect(block.totalChecks).toBe(4);
    expect(block.coverage).toBe(35);
    expect(block.score).toBeNull();
    expect(block.unavailableReason).toBe("coverage_below_minimum");
  });

  it("recuento 2 de 4 (50 %) pero peso 70 %: hay nota con cifra, porque el umbral se aplica al peso", () => {
    // Privacidad (35) y legal (35) evaluadas; las etapas indeterminadas no cuentan en N ni en M: 2 de 4.
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source(
        { privacy: scored(80), legal: scored(100), performance: NOT_EVALUATED, security: NOT_EVALUATED },
        { stages: STAGES_INDETERMINATE },
      ),
    });
    expect(block.resolvedChecks).toBe(2);
    expect(block.totalChecks).toBe(4);
    expect(block.coverage).toBe(70);
    // (35·80 + 35·100) / 70 = 90
    expect(block.score).toBe(90);
    expect(block.unavailableReason).toBeNull();
    expect(block.provisional).toBe(true);
  });

  it("«No aplica» sale del peso: legal no aplicable con resto evaluado da cobertura 100 y sin provisionalidad", () => {
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source({ privacy: scored(80), legal: NOT_APPLICABLE, performance: scored(90), security: scored(80) }),
    });
    // Peso aplicable 65 (35+10+20), todo evaluado: cobertura 100; (35·80 + 10·90 + 20·80)/65 = 5300/65 = 81,5 → 82
    expect(block.coverage).toBe(100);
    expect(block.score).toBe(82);
    expect(block.provisional).toBe(false);
  });
});

describe("Cobertura N de M: solo dimensiones ponderadas aplicables (máx. 4)", () => {
  it("completa: 4 de 4 y sin provisionalidad", () => {
    const block = publishPublicAuditScoreV4({ essentialObservation: "complete", source: source(FULL) });
    expect([block.resolvedChecks, block.totalChecks, block.provisional]).toEqual([4, 4, false]);
  });

  it("provisional: legal no evaluada da 3 de 4 y nota provisional", () => {
    const block = publishPublicAuditScoreV4({ essentialObservation: "complete", source: source({ ...FULL, legal: NOT_EVALUATED }) });
    expect([block.resolvedChecks, block.totalChecks, block.provisional]).toEqual([3, 4, true]);
  });

  it("«No aplica» sale de N y de M: legal no aplicable con resto puntuado da 3 de 3 sin provisionalidad", () => {
    const block = publishPublicAuditScoreV4({ essentialObservation: "complete", source: source({ ...FULL, legal: NOT_APPLICABLE }) });
    expect([block.resolvedChecks, block.totalChecks, block.provisional]).toEqual([3, 3, false]);
  });

  it("sin nota al 35 %: solo privacidad puntuada da 1 de 4 y sin cifra", () => {
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source({ privacy: scored(80), legal: NOT_EVALUATED, performance: NOT_EVALUATED, security: NOT_EVALUATED }),
    });
    expect([block.resolvedChecks, block.totalChecks, block.score, block.coverage]).toEqual([1, 4, null, 35]);
  });

  it("las etapas de peso 0 no cuentan: con etapas indeterminadas la cuenta sigue en 4 de 4 (con provisionalidad)", () => {
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source(FULL, { stages: [{ stageRef: "consent_stage", state: "indeterminate" }, { stageRef: "absence_notice_rule", state: "applicable" }] }),
    });
    expect([block.resolvedChecks, block.totalChecks, block.provisional]).toEqual([4, 4, true]);
  });

  it("sin dimensiones aplicables (M = 0) no lanza: no hay nota por cobertura 0 y N = M = 0", () => {
    const allNotApplicable = { privacy: NOT_APPLICABLE, legal: NOT_APPLICABLE, performance: NOT_APPLICABLE, security: NOT_APPLICABLE };
    const block = publishPublicAuditScoreV4({ essentialObservation: "complete", source: source(allNotApplicable) });
    expect(block).toMatchObject({
      score: null, unavailableReason: "coverage_below_minimum", coverage: 0,
      resolvedChecks: 0, totalChecks: 0, provisional: false, appliedCap: null,
    });
  });
});

describe("P6. Invariante: una nota parcial no es rankable", () => {
  it("una nota con cifra provisional no entra en rankings", () => {
    const block = publishPublicAuditScoreV4({
      essentialObservation: "complete",
      source: source({ ...FULL, legal: NOT_EVALUATED }),
    });
    expect(block.score).not.toBeNull();
    expect(block.provisional).toBe(true);
    expect(isRankableScoreV4(block)).toBe(false);
  });

  it("una nota de observación incompleta no es rankable aunque tenga cifra", () => {
    const block = publishPublicAuditScoreV4({ essentialObservation: "incomplete", source: source(FULL) });
    expect(isRankableScoreV4(block)).toBe(false);
  });

  it("sin nota no es rankable", () => {
    const block = publishPublicAuditScoreV4({ essentialObservation: "complete" });
    expect(isRankableScoreV4(block)).toBe(false);
  });

  it("solo una nota con cifra, completa y no provisional es rankable", () => {
    const block = publishPublicAuditScoreV4({ essentialObservation: "complete", source: source(FULL) });
    expect(isRankableScoreV4(block)).toBe(true);
  });
});
