/**
 * Adaptador puro de los datos de una evaluación V2 a la entrada `ScoreInput` de `assessPublicAuditScoreV3` (T5a de
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`) y de su resultado al campo publicado
 * `scoreV3` (T6-0a: cobertura N/M sobre el catálogo versionado y referencia del tope).
 *
 * No calcula dimensiones, no lee informes y no cablea nada al informe (eso es T5b). Recibe estados ya decididos por el
 * llamador: etapa de consentimiento, hecho de cookies no exentas antes de elegir (regla de ausencia, fuera del MVP) y
 * hallazgos activos con su tope. Los pesos llegan como parámetro versionado.
 */
import {
  SCORE_CAP_VALUES,
  type ActiveFinding,
  type DimensionKey,
  type DimensionState,
  type ScoreInput,
  type ScoreResult,
  type StageState,
} from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import {
  SCORE_V3_CHECK_CATALOG_V1,
  type ScoreV3CheckCatalogEntry,
} from "@desarrolloseguro/core/public-audit-score-v3-check-catalog-v1";
import type { PublicAuditPublishedScoreV3V2 } from "@desarrolloseguro/core/public-audit-published-score-v3-v2";
import {
  PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1,
  resolveScoreV3WeightTable,
  type PublicAuditScoreV3WeightsParameter,
} from "./public-audit-v2-score-v3-weights.js";

export const CONSENT_STAGE_REF = "consent_stage";
export const ABSENCE_NOTICE_STAGE_REF = "absence_notice_rule";

const CATALOG_ENTRY_MISSING = "public_audit_score_v3_catalog_entry_missing";
const CAP_FINDING_MISMATCH = "public_audit_score_v3_cap_finding_mismatch";

export type PublicAuditV2ScoreV3Source = {
  readonly essentialObservation: ScoreInput["essentialObservation"];
  /** Privacidad, cumplimiento legal y rendimiento ya calculados por el llamador. */
  readonly dimensions: Readonly<Record<DimensionKey, DimensionState>>;
  /** Estado de la etapa de consentimiento (`decideConsentStage`). */
  readonly consentStage: StageState;
  /**
   * Hecho para la etapa de ausencia (Q3): `true` si hay cookies no exentas instaladas antes de elegir (etapa pendiente de Luna),
   * `false` si no las hay (etapa «no aplica»), `null` si no se ha podido determinar (etapa indeterminada).
   */
  readonly nonExemptCookiesBeforeChoice: boolean | null;
  /**
   * Hallazgos activos con su tope. `findingRef` es el `findingId` publicado del hallazgo; `capReason: null` cuando el
   * hallazgo no limita la nota.
   */
  readonly activeFindings: readonly ActiveFinding[];
};

/** Traduce el hecho de ausencia al estado de su etapa. Nunca asume «no aplica» si el hecho falta. */
export function absenceStageState(nonExemptCookiesBeforeChoice: boolean | null): StageState {
  if (nonExemptCookiesBeforeChoice === null) return "indeterminate";
  return nonExemptCookiesBeforeChoice ? "indeterminate" : "not_applicable";
}

export function buildPublicAuditV2ScoreV3Input(
  source: PublicAuditV2ScoreV3Source,
  weights: PublicAuditScoreV3WeightsParameter = PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1,
): ScoreInput {
  return {
    essentialObservation: source.essentialObservation,
    dimensions: source.dimensions,
    stages: [
      { stageRef: CONSENT_STAGE_REF, state: source.consentStage },
      { stageRef: ABSENCE_NOTICE_STAGE_REF, state: absenceStageState(source.nonExemptCookiesBeforeChoice) },
    ],
    activeFindings: source.activeFindings,
    weights: resolveScoreV3WeightTable(weights, source.dimensions.performance),
  };
}

/**
 * Cobertura N de M sobre el catálogo versionado. Una dimensión resuelve si está «puntuada» o «no aplica»; una etapa,
 * si está «aplicable» o «no aplica». «No evaluada» e «indeterminada» no resuelven. Una entrada del catálogo que no
 * aparece en la entrada es error: nunca se asume resuelta.
 */
export function countScoreV3Resolution(
  input: Pick<ScoreInput, "dimensions" | "stages">,
  catalog: readonly ScoreV3CheckCatalogEntry[] = SCORE_V3_CHECK_CATALOG_V1,
): { resolvedChecks: number; totalChecks: number } {
  let resolvedChecks = 0;
  for (const entry of catalog) {
    const resolved = entry.kind === "dimension"
      ? dimensionResolves(input.dimensions, entry.checkRef)
      : stageResolves(input.stages, entry.checkRef);
    if (resolved) resolvedChecks += 1;
  }
  return { resolvedChecks, totalChecks: catalog.length };
}

function dimensionResolves(dimensions: ScoreInput["dimensions"], key: DimensionKey): boolean {
  const state = dimensions[key];
  if (state === undefined) throw new Error(CATALOG_ENTRY_MISSING);
  return state.status === "scored" || state.status === "not_applicable";
}

function stageResolves(stages: ScoreInput["stages"], stageRef: string): boolean {
  const stage = stages.find((item) => item.stageRef === stageRef);
  if (stage === undefined) throw new Error(CATALOG_ENTRY_MISSING);
  return stage.state === "applicable" || stage.state === "not_applicable";
}

/**
 * Referencia del tope aplicado: el hallazgo de menor valor de tope y, a igualdad, el de `findingRef` menor en orden
 * alfabético. Devuelve null si ningún hallazgo limita la nota.
 */
export function resolveAppliedCapFindingRef(findings: readonly ActiveFinding[]): string | null {
  let chosen: { findingRef: string; value: number } | null = null;
  for (const finding of findings) {
    if (finding.capReason === null) continue;
    const value = SCORE_CAP_VALUES[finding.capReason];
    if (chosen === null || value < chosen.value ||
        (value === chosen.value && finding.findingRef < chosen.findingRef)) {
      chosen = { findingRef: finding.findingRef, value };
    }
  }
  return chosen?.findingRef ?? null;
}

/**
 * Traduce el resultado del módulo de cálculo y la entrada que lo produjo al bloque publicado `scoreV3`. Exige que el
 * hallazgo elegido tenga el tope igual a `appliedCap`; si no, lanza error en lugar de publicar una incoherencia.
 */
export function buildPublicAuditV2PublishedScoreV3(
  result: ScoreResult,
  input: ScoreInput,
): PublicAuditPublishedScoreV3V2 {
  const { resolvedChecks, totalChecks } = countScoreV3Resolution(input);
  const appliedCapFindingRef = resolveAppliedCapFindingRef(input.activeFindings);
  if (result.appliedCap === null) {
    if (appliedCapFindingRef !== null) throw new Error(CAP_FINDING_MISMATCH);
  } else {
    const finding = input.activeFindings.find((item) => item.findingRef === appliedCapFindingRef);
    if (appliedCapFindingRef === null || finding?.capReason == null ||
        SCORE_CAP_VALUES[finding.capReason] !== result.appliedCap) {
      throw new Error(CAP_FINDING_MISMATCH);
    }
  }
  return {
    score: result.score,
    unavailableReason: result.unavailableReason,
    appliedCap: result.appliedCap,
    coverage: result.coverage,
    completeness: result.completeness,
    provisional: result.provisional,
    resolvedChecks,
    totalChecks,
    appliedCapFindingRef,
  };
}
