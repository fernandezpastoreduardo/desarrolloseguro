import { describe, expect, it } from "vitest";
import { calculatePublicAuditDimensionScoresV3 } from "./public-audit-dimension-scores-v3.js";

const fact = (factGroupRef: string, causalRuleRef: string) => ({ factGroupRef, causalRuleRef, evidenceRefs: [`row-${factGroupRef}`] });
const rubric = (factGroupRef: string, consequencePenalty: number, distributionPenalty = 0) =>
  ({ factGroupRef, consequencePenalty, distributionPenalty });

describe("calculatePublicAuditDimensionScoresV3", () => {
  it("vale 100 en ambas dimensiones sin grupos", () => {
    expect(calculatePublicAuditDimensionScoresV3({ factGroups: [], rubricGroups: [] })).toEqual({
      privacy: { status: "scored", score: 100 },
      legal: { status: "scored", score: 100 },
    });
  });

  it("resta solo las penalizaciones del grupo en su dimensión, sin doble conteo", () => {
    const result = calculatePublicAuditDimensionScoresV3({
      factGroups: [
        fact("g-store", "tracker_storage_before_choice_v1"),
        fact("g-id", "tracker_identifier_before_choice_v1"),
      ],
      rubricGroups: [rubric("g-store", 50), rubric("g-id", 8)],
    });
    expect(result.legal).toEqual({ status: "scored", score: 50 });
    expect(result.privacy).toEqual({ status: "scored", score: 92 });
  });

  it("suma la penalización por distribución al mismo grupo y no baja de cero", () => {
    const result = calculatePublicAuditDimensionScoresV3({
      factGroups: [fact("g-a", "tracker_identifier_accredited_after_reject_v1")],
      rubricGroups: [rubric("g-a", 61, 30)],
    });
    expect(result.privacy).toEqual({ status: "scored", score: 9 });
    const floor = calculatePublicAuditDimensionScoresV3({
      factGroups: [fact("g-a", "tracker_identifier_accredited_after_reject_v1"), fact("g-b", "tracker_request_after_reject_v1")],
      rubricGroups: [rubric("g-a", 61, 30), rubric("g-b", 61, 30)],
    });
    expect(floor.privacy).toEqual({ status: "scored", score: 0 });
  });

  it("no penaliza candidatos ni grupos fuera de las dimensiones iniciales", () => {
    const result = calculatePublicAuditDimensionScoresV3({
      factGroups: [
        fact("g-cand", "tracker_identifier_candidate_before_choice_v1"),
        fact("g-tls", "tls_certificate_failure_v1"),
      ],
      rubricGroups: [rubric("g-cand", 0), rubric("g-tls", 61)],
    });
    expect(result.privacy).toEqual({ status: "scored", score: 100 });
    expect(result.legal).toEqual({ status: "scored", score: 100 });
  });

  it("rechaza un grupo sin resultado de rúbrica, un resultado sin grupo y un grupo repetido", () => {
    expect(() => calculatePublicAuditDimensionScoresV3({
      factGroups: [fact("g-a", "tracker_storage_before_choice_v1")],
      rubricGroups: [],
    })).toThrow("public_audit_dimension_scores_v3_invalid");
    expect(() => calculatePublicAuditDimensionScoresV3({
      factGroups: [],
      rubricGroups: [rubric("g-a", 50)],
    })).toThrow("public_audit_dimension_scores_v3_invalid");
    expect(() => calculatePublicAuditDimensionScoresV3({
      factGroups: [fact("g-a", "tracker_storage_before_choice_v1"), fact("g-a", "tracker_storage_after_reject_v1")],
      rubricGroups: [rubric("g-a", 50), rubric("g-a", 50)],
    })).toThrow("public_audit_dimension_scores_v3_invalid");
  });

  it("rechaza un grupo cuya regla no está en la tabla", () => {
    expect(() => calculatePublicAuditDimensionScoresV3({
      factGroups: [fact("g-x", "regla_inexistente_v1")],
      rubricGroups: [rubric("g-x", 50)],
    })).toThrow("public_audit_dimension_table_unknown_rule");
  });
});
