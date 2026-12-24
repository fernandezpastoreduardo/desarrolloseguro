import { describe, expect, it } from "vitest";
import { calculatePublicAuditRubricV2 } from "./public-audit-rubric-v2.js";
import { calculatePublicAuditRubricV3 } from "./public-audit-rubric-v3.js";
import { calculatePublicAuditDimensionScoresV3 } from "./public-audit-dimension-scores-v3.js";
import { assessPublicAuditScoreV3 } from "./public-audit-rubric-v3-score.js";
import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";

/*
 * Golden de PL1: L1 (almacenamiento antes de elegir) y L3 (ausencia de aviso) con las mismas filas de evidencia.
 * «Antes» es la salida del código previo al cambio (volcado en verde/PL1-golden-antes.json): V2 = 0, cumplimiento legal = 0,
 * nota = 54 con pesos 45/45/10 y rendimiento 90. «Después»: la rúbrica V3 y la dimensión legal cuentan la penalización una vez.
 * La V2 no cambia: los informes publicados con ella no se recalculan.
 */
const EVIDENCE = ["evidence-one", "evidence-law"];
const A = "22222222-2222-4222-8222-222222222222";
const B = "33333333-3333-4333-8333-333333333333";
const ANTES = { v2Score: 0, legalDimension: 0, note: 54 } as const;
const DESPUES = { v3Score: 50, legalDimension: 50, note: 77 } as const;

const legalFinding = (findingId: string): PublicAuditFindingV1 => ({
  findingId,
  findingCode: "legal_violation",
  classification: "legal",
  phase: "accepted",
  status: "accredited",
  severity: "grave",
  certainty: "confirmed",
  evidenceRefs: EVIDENCE,
  sourceRefs: ["source-law"],
  legalBasisRefs: ["source-law"],
});

const rubricInput = {
  essentialObservationStatus: "complete" as const,
  findings: [legalFinding(A), legalFinding(B)],
  factGroups: [
    { factGroupRef: "l1", findingIds: [A], evidenceRefs: EVIDENCE },
    { factGroupRef: "l3", findingIds: [B], evidenceRefs: EVIDENCE },
  ],
  evidenceRefs: EVIDENCE,
  sourceRefs: ["source-law"],
};

const weights = {
  base: { privacy: 45, legal: 45, performance: 10 },
  lowPerformance: { threshold: 80, weights: { privacy: 40, legal: 40, performance: 20 } },
};

describe("golden PL1: L1 y L3 con las mismas filas", () => {
  it("la rúbrica V2 (informes publicados) no cambia: sigue sumando 50 + 50", () => {
    expect(calculatePublicAuditRubricV2(rubricInput).score).toBe(ANTES.v2Score);
  });

  it("la rúbrica V3 (informes nuevos) cuenta una sola penalización de 50", () => {
    const v3 = calculatePublicAuditRubricV3(rubricInput);
    expect(v3).toMatchObject({ rubricVersion: "public-audit-rubric-v3", score: DESPUES.v3Score });
  });

  it("la dimensión de cumplimiento legal pasa de 0 a 50", () => {
    const groups = calculatePublicAuditRubricV3(rubricInput).groups;
    const dims = calculatePublicAuditDimensionScoresV3({
      factGroups: [
        { factGroupRef: "l1", causalRuleRef: "tracker_storage_before_choice_v1", evidenceRefs: EVIDENCE },
        { factGroupRef: "l3", causalRuleRef: "no_notice_unexempt_cookies_before_choice_v1", evidenceRefs: EVIDENCE },
      ],
      rubricGroups: groups.map((g) => ({ factGroupRef: g.factGroupRef, consequencePenalty: g.consequencePenalty, distributionPenalty: g.distributionPenalty })),
    });
    expect(dims.legal).toEqual({ status: "scored", score: DESPUES.legalDimension });
  });

  it("la nota global con pesos 45/45/10 pasa de 54 a 77 (efecto demostrado)", () => {
    const note = (legal: number) => assessPublicAuditScoreV3({
      essentialObservation: "complete",
      dimensions: {
        privacy: { status: "scored", score: 100 },
        legal: { status: "scored", score: legal },
        performance: { status: "scored", score: 90 },
      },
      stages: [],
      activeFindings: [],
      weights,
    }).score;
    expect(note(0)).toBe(ANTES.note);
    expect(note(DESPUES.legalDimension)).toBe(DESPUES.note);
  });
});
