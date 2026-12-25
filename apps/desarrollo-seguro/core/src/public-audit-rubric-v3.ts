import {
  calculatePublicAuditRubricV2,
  type PublicAuditRubricGroupResultV2,
  type PublicAuditRubricInputV2,
  type PublicAuditRubricSeverityCapV2,
} from "./public-audit-rubric-v2.js";
import { sumPenaltiesOnSharedEvidenceV1 } from "./public-audit-shared-evidence-penalty-v1.js";

/**
 * Rúbrica V3 (PL1): igual que la V2 en validación, grupos, gravedad y topes, pero las penalizaciones de grupos que
 * comparten filas de evidencia cuentan una vez (ver `public-audit-shared-evidence-penalty-v1.ts`).
 *
 * Versión nueva de rúbrica: los informes ya publicados con `public-audit-rubric-v2` se siguen calculando con la V2 y no se
 * recalculan (el parser despacha por `rubricVersion`). Los informes nuevos usan la V3.
 */
export const PUBLIC_AUDIT_RUBRIC_VERSION_V3 = "public-audit-rubric-v3" as const;

export type PublicAuditRubricResultV3 = {
  rubricVersion: typeof PUBLIC_AUDIT_RUBRIC_VERSION_V3;
  score: number | null;
  reasonCode: "essential_observation_incomplete" | null;
  groups: PublicAuditRubricGroupResultV2[];
  severityCaps: PublicAuditRubricSeverityCapV2[];
};

export function calculatePublicAuditRubricV3(input: PublicAuditRubricInputV2): PublicAuditRubricResultV3 {
  const base = calculatePublicAuditRubricV2(input);
  if (base.reasonCode !== null) {
    return { rubricVersion: PUBLIC_AUDIT_RUBRIC_VERSION_V3, score: null, reasonCode: base.reasonCode, groups: base.groups, severityCaps: base.severityCaps };
  }
  const evidenceByGroup = new Map(input.factGroups.map((group) => [group.factGroupRef, group.evidenceRefs]));
  const penalty = sumPenaltiesOnSharedEvidenceV1(base.groups.filter((group) => group.severity !== "none").map((group) => {
    const evidenceRefs = evidenceByGroup.get(group.factGroupRef);
    if (evidenceRefs === undefined) throw new Error("public_audit_rubric_v3_invalid");
    return { evidenceRefs, penalty: group.consequencePenalty + group.distributionPenalty };
  }));
  const maximum = base.severityCaps.reduce((cap, item) => Math.min(cap, item.maximum), 100);
  return {
    rubricVersion: PUBLIC_AUDIT_RUBRIC_VERSION_V3,
    score: Math.min(Math.max(100 - penalty, 0), maximum),
    reasonCode: null,
    groups: base.groups,
    severityCaps: base.severityCaps,
  };
}

/** Versiones de rúbrica que el parser de informes acepta. La V2 se mantiene para leer informes publicados. */
export const PUBLIC_AUDIT_SUPPORTED_RUBRIC_VERSIONS_V2_V3 = ["public-audit-rubric-v2", PUBLIC_AUDIT_RUBRIC_VERSION_V3] as const;
export type PublicAuditSupportedRubricVersionV2V3 = (typeof PUBLIC_AUDIT_SUPPORTED_RUBRIC_VERSIONS_V2_V3)[number];
