import { describe, expect, it } from "vitest";
import { calculatePublicAuditDimensionScoresV3 } from "./public-audit-dimension-scores-v3.js";

/*
 * PL1: en la dimensión de cumplimiento legal, L1 (almacenamiento antes de elegir) y L3 (ausencia de aviso) con las mismas
 * filas de evidencia cuentan una sola penalización (50), no 50 + 50.
 */
describe("dimensiones V3: filas de evidencia compartidas", () => {
  it("L1 y L3 con las mismas filas dejan cumplimiento legal en 50, no en 0", () => {
    const scores = calculatePublicAuditDimensionScoresV3({
      factGroups: [
        { factGroupRef: "l1", causalRuleRef: "tracker_storage_before_choice_v1", evidenceRefs: ["row-1", "row-2"] },
        { factGroupRef: "l3", causalRuleRef: "no_notice_unexempt_cookies_before_choice_v1", evidenceRefs: ["row-1", "row-2"] },
      ],
      rubricGroups: [
        { factGroupRef: "l1", consequencePenalty: 50, distributionPenalty: 0 },
        { factGroupRef: "l3", consequencePenalty: 50, distributionPenalty: 0 },
      ],
    });
    expect(scores.legal).toEqual({ status: "scored", score: 50 });
    expect(scores.privacy).toEqual({ status: "scored", score: 100 });
  });

  it("grupos legales con filas propias conservan cada penalización", () => {
    const scores = calculatePublicAuditDimensionScoresV3({
      factGroups: [
        { factGroupRef: "l1", causalRuleRef: "tracker_storage_before_choice_v1", evidenceRefs: ["row-1"] },
        { factGroupRef: "l3", causalRuleRef: "no_notice_unexempt_cookies_before_choice_v1", evidenceRefs: ["row-9"] },
      ],
      rubricGroups: [
        { factGroupRef: "l1", consequencePenalty: 50, distributionPenalty: 0 },
        { factGroupRef: "l3", consequencePenalty: 50, distributionPenalty: 0 },
      ],
    });
    expect(scores.legal).toEqual({ status: "scored", score: 0 });
  });
});
