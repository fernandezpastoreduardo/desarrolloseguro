/**
 * Puntuación por dimensión de privacidad y cumplimiento legal (T5c, spec de dimensiones, «Cálculo de cada dimensión»).
 *
 * Cada dimensión parte de 100 y resta la penalización por consecuencia y por distribución de sus grupos acreditados y
 * confirmados. Las penalizaciones vienen ya calculadas por `calculatePublicAuditRubricV2`: este módulo no las recalcula,
 * solo las reparte por dimensión según la tabla cerrada. Sin doble conteo: cada grupo pertenece a una única dimensión.
 * Un grupo de candidato o fuera de las dimensiones iniciales no penaliza.
 */
import { dimensionAssignmentOfCausalRuleV3 } from "./public-audit-dimension-table-v3.js";
import type { DimensionState } from "./public-audit-rubric-v3-score.js";

export type PublicAuditDimensionFactGroupV3 = {
  readonly factGroupRef: string;
  readonly causalRuleRef: string;
};

/** Resultado de grupo de `calculatePublicAuditRubricV2` (solo los campos que usa este cálculo). */
export type PublicAuditDimensionRubricGroupV3 = {
  readonly factGroupRef: string;
  readonly consequencePenalty: number;
  readonly distributionPenalty: number;
};

export type PublicAuditDimensionScoresV3 = {
  readonly privacy: DimensionState;
  readonly legal: DimensionState;
};

const INVALID = "public_audit_dimension_scores_v3_invalid";

/**
 * Calcula privacidad y cumplimiento legal. Exige una correspondencia uno a uno entre grupos de hechos y grupos de la
 * rúbrica: un grupo sin resultado o un resultado sin grupo se rechaza.
 */
export function calculatePublicAuditDimensionScoresV3(input: {
  readonly factGroups: readonly PublicAuditDimensionFactGroupV3[];
  readonly rubricGroups: readonly PublicAuditDimensionRubricGroupV3[];
}): PublicAuditDimensionScoresV3 {
  const rubricByRef = indexRubricGroups(input.rubricGroups);
  if (input.factGroups.length !== rubricByRef.size) throw new Error(INVALID);
  const factRefs = new Set<string>();
  const penalties = { privacy: 0, legal: 0 };

  for (const group of input.factGroups) {
    if (factRefs.has(group.factGroupRef)) throw new Error(INVALID);
    factRefs.add(group.factGroupRef);
    const rubricGroup = rubricByRef.get(group.factGroupRef);
    if (rubricGroup === undefined) throw new Error(INVALID);
    const assignment = dimensionAssignmentOfCausalRuleV3(group.causalRuleRef);
    if (assignment === "privacy" || assignment === "legal") {
      penalties[assignment] += rubricGroup.consequencePenalty + rubricGroup.distributionPenalty;
    }
  }

  return {
    privacy: scoredFromPenalties(penalties.privacy),
    legal: scoredFromPenalties(penalties.legal),
  };
}

function indexRubricGroups(groups: readonly PublicAuditDimensionRubricGroupV3[]): Map<string, PublicAuditDimensionRubricGroupV3> {
  const byRef = new Map<string, PublicAuditDimensionRubricGroupV3>();
  for (const group of groups) {
    if (!Number.isInteger(group.consequencePenalty) || group.consequencePenalty < 0 ||
        !Number.isInteger(group.distributionPenalty) || group.distributionPenalty < 0 ||
        byRef.has(group.factGroupRef)) {
      throw new Error(INVALID);
    }
    byRef.set(group.factGroupRef, group);
  }
  return byRef;
}

function scoredFromPenalties(total: number): DimensionState {
  return { status: "scored", score: Math.max(0, 100 - total) };
}
