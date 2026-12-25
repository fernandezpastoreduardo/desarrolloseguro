/**
 * Productor del bloque `scoreV4` (DIC40D; spec `agentic-guidelines/desarrollo-seguro/public-audit-v4-partial-score.md`,
 * dictamen 40 A). Hermano de `scoreV3`: lo llama el compositor solo con la opción `partialScoreV4` (bandera
 * `DS_PUBLIC_AUDIT_V4_PARTIAL_SCORE_ENABLED`, apagada por defecto).
 *
 * Calcula con `assessPublicAuditScoreV4` a partir de las mismas dimensiones y etapas que la V3, más la dimensión de
 * seguridad. Sin fuente (dimensiones no construidas) no inventa nota: todas las dimensiones quedan «no evaluadas».
 * Los topes V3 se traducen: solo los de la V4 limitan la nota; la redirección HTTP→HTTPS no (dictamen 31 §3).
 */
import {
  assessPublicAuditScoreV4,
  DIMENSION_KEYS_V4,
  PUBLIC_AUDIT_RUBRIC_V4,
  SCORE_CAP_VALUES_V4,
  type ActiveFindingV4,
  type DimensionKeyV4,
  type DimensionStateV4,
  type ScoreCapReasonV4,
  type StageInputV4,
} from "@desarrolloseguro/core/public-audit-rubric-v4-score";
import {
  PUBLIC_AUDIT_SCORE_V4_METHODOLOGY_EQUIVALENCE,
  type PublicAuditPublishedScoreV4V2,
} from "@desarrolloseguro/core/public-audit-published-score-v4-v2";
import type { ScoreCapReason as ScoreCapReasonV3 } from "@desarrolloseguro/core/public-audit-rubric-v3-score";

/** Etapas que cuentan como comprobaciones de la V4 además de las cuatro dimensiones (N de M). */
const STAGE_REFS_V4 = ["consent_stage", "absence_notice_rule"] as const;
/** Total de comprobaciones de la V4: cuatro dimensiones y dos etapas. */
export const SCORE_V4_CHECK_TOTAL = DIMENSION_KEYS_V4.length + STAGE_REFS_V4.length;

const NOT_EVALUATED: DimensionStateV4 = { status: "not_evaluated" };

export type PublicAuditScoreV4PublicationSource = {
  readonly dimensions: Readonly<Record<DimensionKeyV4, DimensionStateV4>>;
  readonly stages: readonly StageInputV4[];
  /** Hallazgos activos con el tope de la V3; la traducción a la V4 se hace aquí. */
  readonly activeFindings: readonly { readonly findingRef: string; readonly capReason: ScoreCapReasonV3 | null }[];
};

export type PublicAuditScoreV4PublicationInput = {
  readonly essentialObservation: "complete" | "incomplete" | "failed";
  readonly source?: PublicAuditScoreV4PublicationSource;
};

/** Bloque `scoreV4` de un informe nuevo con la opción V4 encendida. */
export function publishPublicAuditScoreV4(input: PublicAuditScoreV4PublicationInput): PublicAuditPublishedScoreV4V2 {
  const dimensions = input.source?.dimensions ?? {
    privacy: NOT_EVALUATED, legal: NOT_EVALUATED, performance: NOT_EVALUATED, security: NOT_EVALUATED,
  };
  const stages = input.source?.stages ?? [];
  const activeFindings = (input.source?.activeFindings ?? []).map(toActiveFindingV4);
  const result = assessPublicAuditScoreV4({
    essentialObservation: input.essentialObservation,
    dimensions,
    stages,
    activeFindings,
  });
  const appliedCapFindingRef = appliedCapFindingRefV4(activeFindings);
  if ((result.appliedCap === null) !== (appliedCapFindingRef === null)) {
    throw new Error("public_audit_score_v4_cap_finding_mismatch");
  }
  return {
    rubricVersion: PUBLIC_AUDIT_RUBRIC_V4,
    score: result.score,
    unavailableReason: result.unavailableReason,
    appliedCap: result.appliedCap,
    coverage: result.coverage,
    provisional: result.provisional,
    resolvedChecks: resolvedChecksV4(dimensions, stages),
    totalChecks: SCORE_V4_CHECK_TOTAL,
    appliedCapFindingRef,
    dimensions,
    methodologyEquivalence: PUBLIC_AUDIT_SCORE_V4_METHODOLOGY_EQUIVALENCE,
  };
}

/**
 * Traduce el tope de la V3 a la V4. Un tope que la V4 no conoce (redirección HTTP→HTTPS, dictamen 31 §3) no limita la
 * nota: el hallazgo queda activo pero sin tope.
 */
export function toCapReasonV4(reason: ScoreCapReasonV3 | null): ScoreCapReasonV4 | null {
  if (reason === null) return null;
  return Object.hasOwn(SCORE_CAP_VALUES_V4, reason) ? (reason as ScoreCapReasonV4) : null;
}

function toActiveFindingV4(finding: { readonly findingRef: string; readonly capReason: ScoreCapReasonV3 | null }): ActiveFindingV4 {
  return { findingRef: finding.findingRef, capReason: toCapReasonV4(finding.capReason) };
}

/** Hallazgo que fija el tope: el de menor valor y, a igualdad, el de referencia alfabética menor (como en la V3). */
function appliedCapFindingRefV4(findings: readonly ActiveFindingV4[]): string | null {
  let chosen: { readonly findingRef: string; readonly value: number } | null = null;
  for (const finding of findings) {
    if (finding.capReason === null) continue;
    const value = SCORE_CAP_VALUES_V4[finding.capReason];
    if (chosen === null || value < chosen.value || (value === chosen.value && finding.findingRef < chosen.findingRef)) {
      chosen = { findingRef: finding.findingRef, value };
    }
  }
  return chosen?.findingRef ?? null;
}

function resolvedChecksV4(
  dimensions: Readonly<Record<DimensionKeyV4, DimensionStateV4>>,
  stages: readonly StageInputV4[],
): number {
  const dimensionsResolved = DIMENSION_KEYS_V4.filter((key) => {
    const status = dimensions[key].status;
    return status === "scored" || status === "not_applicable";
  }).length;
  const stagesResolved = STAGE_REFS_V4.filter((ref) => {
    const stage = stages.find((item) => item.stageRef === ref);
    return stage !== undefined && (stage.state === "applicable" || stage.state === "not_applicable");
  }).length;
  return dimensionsResolved + stagesResolved;
}
