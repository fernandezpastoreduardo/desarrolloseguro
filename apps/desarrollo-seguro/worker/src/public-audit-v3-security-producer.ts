/**
 * Productor de la nota V3 con Seguridad (SEC4W-2, `agentic-guidelines/desarrollo-seguro/public-audit-v3-security-weights.md`).
 *
 * Traduce las dimensiones ya calculadas del informe al módulo puro `assessPublicAuditScoreV3WithSecurity` (pesos fijos
 * 35/35/10/20) y publica el resultado en el bloque `scoreV3` existente. Está detrás de la bandera
 * `DS_PUBLIC_AUDIT_V3_SECURITY_SCORE_ENABLED`, apagada por defecto: sin ella el informe no cambia.
 *
 * Convenciones de cobertura (mismas que la adaptación T5a, para no cambiar el parser del bloque):
 * - una dimensión «resuelve» si está puntuada con todos sus controles evaluados (m = n) o si no aplica; una puntuada
 *   con controles sin evaluar no resuelve y hace el informe provisional;
 * - N = dimensiones resueltas, M = 4 (privacidad, cumplimiento legal, rendimiento y seguridad).
 * Privacidad (n = 4) y cumplimiento legal (n = 3) entran con los controles medidos del dictamen 37, punto 1 (SEC4W-5); el
 * rendimiento sigue con m = n = 1.
 */
import {
  assessPublicAuditScoreV3WithSecurity,
  PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS,
  type SecurityScoreV3DimensionState,
  type SecurityScoreV3Key,
} from "@desarrolloseguro/core/public-audit-score-v3-security-v1";
import type { PublicAuditPublishedScoreV3V2 } from "@desarrolloseguro/core/public-audit-published-score-v3-v2";
import type { ActiveFinding, DimensionKey, DimensionState } from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import type { SecurityDimensionResultV1 } from "@desarrolloseguro/core/public-audit-security-dimension-v1";
import { controlCountsV3, type PrivacyLegalControlIdV3 } from "@desarrolloseguro/core/public-audit-privacy-legal-controls-v3";
import { resolveAppliedCapFindingRef } from "./public-audit-v2-score-v3-adapter.js";
import type { PrivacyLegalControlMeasurementV3 } from "./public-audit-privacy-legal-control-measurement-v3.js";

/** Bandera del productor. Ausente o `false`: apagado. Cualquier otro valor distinto de `true` aborta el arranque. */
export function resolvePublicAuditV3SecurityScoreEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V3_SECURITY_SCORE_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v3_security_score_flag_invalid");
}

export type PublicAuditV3SecurityProducerInput = {
  readonly essentialObservation: "complete" | "incomplete" | "failed";
  /** Privacidad, cumplimiento legal y rendimiento ya calculados (fuente del informe). */
  readonly dimensions: Readonly<Record<Exclude<DimensionKey, "security">, DimensionState>>;
  /** Estado de la dimensión de seguridad (`securityDimensionStateOf`). */
  readonly security: SecurityScoreV3DimensionState;
  /** Hallazgos activos con su tope. Solo los que tienen `capReason` limitan la nota. */
  readonly activeFindings: readonly ActiveFinding[];
  /**
   * Decisión del tope TLS del módulo de Seguridad (`tlsCap.applies`, exposición efectiva, dictamen 34 E3). Con Seguridad
   * evaluada es obligatoria: un hallazgo TLS solo limita la nota si el módulo también confirma la exposición. Sin
   * Seguridad evaluada, `null`, y el hallazgo mantiene su tope.
   */
  readonly securityTlsCapApplies: boolean | null;
  /**
   * Controles P1–P4 y L1–L3 medidos (`measurePrivacyLegalControlsV3`), tengan o no hallazgo (SEC4W-5, dictamen 37, punto
   * 1). Privacidad y cumplimiento legal pesan según los controles medidos; un control no medido deja la nota provisional.
   */
  readonly controls: PrivacyLegalControlMeasurementV3;
  /** Controles que no aplican a este sitio (p. ej. P3 si la etapa de consentimiento no aplica). Salen del total. */
  readonly controlsNotApplicable?: readonly PrivacyLegalControlIdV3[];
};

const DIMENSION_TOTAL_V3 = 4;

/** Estado de seguridad a partir del resultado de la dimensión. Sin medición utilizable, no evaluada. */
export function securityDimensionStateOf(
  result: Pick<SecurityDimensionResultV1, "evaluation" | "score" | "measured" | "applicable">,
): SecurityScoreV3DimensionState {
  if (result.evaluation === "not_applicable") return { status: "not_applicable" };
  if (result.evaluation !== "scored" || result.score === null) return { status: "not_evaluated" };
  return { status: "scored", score: result.score, evaluatedControls: result.measured, totalControls: result.applicable };
}

/** Bloque `scoreV3` de un informe con la nota V3 con Seguridad. */
export function publishPublicAuditScoreV3Security(input: PublicAuditV3SecurityProducerInput): PublicAuditPublishedScoreV3V2 {
  const dimensions = toSecurityDimensions(input);
  const findings = activeFindingsFor(input);
  const result = assessPublicAuditScoreV3WithSecurity({
    essentialObservation: input.essentialObservation,
    dimensions,
    capReasons: findings.flatMap((finding) => (finding.capReason === null ? [] : [finding.capReason])),
  });
  const keys = Object.keys(PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS) as SecurityScoreV3Key[];
  const resolved = keys.filter((key) => isResolved(dimensions[key])).length;
  const applicable = keys.filter((key) => dimensions[key].status !== "not_applicable");
  const applicableWeight = applicable.reduce((sum, key) => sum + PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS[key], 0);
  const measuredWeight = applicable.reduce((sum, key) => sum + PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS[key] * measuredShare(key, dimensions[key]), 0);
  return {
    score: result.score,
    unavailableReason: result.unavailableReason,
    appliedCap: result.appliedCap,
    coverage: applicableWeight === 0 ? 0 : Math.round((measuredWeight / applicableWeight) * 100),
    completeness: result.score === null || result.provisional ? "partial" : "complete",
    provisional: result.provisional,
    resolvedChecks: resolved,
    totalChecks: DIMENSION_TOTAL_V3,
    appliedCapFindingRef: resolveAppliedCapFindingRef(findings),
  };
}

/**
 * Con Seguridad evaluada, el tope TLS lo decide el módulo (exposición efectiva): el hallazgo TLS solo cuenta si
 * `securityTlsCapApplies` es verdadero. Sin Seguridad evaluada se conservan los hallazgos tal cual.
 */
function activeFindingsFor(input: PublicAuditV3SecurityProducerInput): readonly ActiveFinding[] {
  if (input.security.status === "not_evaluated") return input.activeFindings;
  if (input.securityTlsCapApplies === null) throw new Error("public_audit_v3_security_tls_cap_unknown");
  if (input.securityTlsCapApplies) return input.activeFindings;
  return input.activeFindings.filter((finding) => finding.capReason !== "tls_certificate_expired");
}

function toSecurityDimensions(
  input: PublicAuditV3SecurityProducerInput,
): Record<SecurityScoreV3Key, SecurityScoreV3DimensionState> {
  const counts = controlCountsV3(input.controls, input.controlsNotApplicable);
  return {
    privacy: fromRubricDimension(input.dimensions.privacy, counts.privacy),
    legal: fromRubricDimension(input.dimensions.legal, counts.legal),
    performance: fromRubricDimension(input.dimensions.performance, { measured: 1, total: 1 }),
    security: input.security,
  };
}

/**
 * Privacidad y cumplimiento legal: `m` controles medidos de `n` (dictamen 37, punto 1). Una dimensión puntuada sin ningún
 * control medido no se puede sostener: se trata como no evaluada. El rendimiento sigue con un único control (n = 1).
 */
function fromRubricDimension(
  state: DimensionState,
  control: { readonly measured: number; readonly total: number },
): SecurityScoreV3DimensionState {
  if (state.status === "not_applicable") return { status: "not_applicable" };
  if (state.status !== "scored" || control.measured === 0) return { status: "not_evaluated" };
  return { status: "scored", score: state.score, evaluatedControls: control.measured, totalControls: control.total };
}

/** Una dimensión resuelve si no aplica o si está puntuada con todos sus controles evaluados. */
function isResolved(state: SecurityScoreV3DimensionState): boolean {
  if (state.status === "not_applicable") return true;
  return state.status === "scored" && state.evaluatedControls === state.totalControls;
}

/**
 * Parte medida de una dimensión aplicable, igual que en el módulo: m/n; 0 si no está puntuada o si Seguridad tiene
 * menos del 50 % de controles evaluados (se trata como no evaluada, dictamen 31, punto 1).
 */
function measuredShare(key: SecurityScoreV3Key, state: SecurityScoreV3DimensionState): number {
  if (state.status !== "scored") return 0;
  const share = state.evaluatedControls / state.totalControls;
  return key === "security" && share < 0.5 ? 0 : share;
}
