/**
 * Constructor de la entrada de la nota V3 a partir del informe (T5c de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md y de public-audit-v2-scoring-dimensions.md).
 *
 * Reúne las dimensiones ya calculadas (privacidad y cumplimiento legal desde los grupos de la rúbrica; rendimiento desde
 * las filas `scan-performance-v1`). Lo que está fuera del MVP se declara explícitamente y nunca se supone resuelto:
 * - etapa de consentimiento: la publicada en el informe (T2b, `consentStage`); sin etapa publicada, `indeterminate`, y la
 *   nota es provisional y sin sello;
 * - regla de ausencia: hecho `null` (no determinado), que da etapa `indeterminate`;
 * - topes técnicos (dictamen #21 D, 50): hallazgos acreditados `https_redirect_missing` (variante A, con hecho de
 *   transporte presente) y `tls_certificate_expired`, este último solo si el hallazgo figura entre los elegibles
 *   (dictamen 24 §1.3, `evaluatePublicAuditTlsTechnicalCapV1`). Se leen de `findings`; sin ese argumento no hay topes
 *   técnicos. El tope mínimo prevalece y no se acumulan (core, `assessPublicAuditScoreV3`).
 * - topes L1: sobre grupos `tracker_storage_before_choice_v1` acreditados con gravedad grave o crítica, el motivo lo decide
 *   `l1CapReasonV3` con la etapa publicada (SEC4W-7, dictamen 10 §3, dictamen 37 p.1, dictamen 39 §5, spec §8.6): 39 con
 *   ausencia de mecanismo visible comprobada y reproducible; 50 con mecanismo visible o resultado indeterminado; sin
 *   etapa, motivo o comprobación, sin tope: el hallazgo no entra en `activeFindings`, pero sí cuenta en la dimensión.
 *   «Política de cookies no localizada» no es ausencia de mecanismo visible y no activa el 39.
 */
import type { DimensionState, StageState } from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import type { PublishedConsentStageMotiveV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { l1CapReasonV3, type L1CapReasonV3 } from "./public-audit-l1-cap-verification-v3.js";
import {
  calculatePublicAuditDimensionScoresV3,
  type PublicAuditDimensionFactGroupV3,
  type PublicAuditDimensionRubricGroupV3,
} from "@desarrolloseguro/core/public-audit-dimension-scores-v3";
import { performanceDimensionV3 } from "@desarrolloseguro/core/public-audit-performance-dimension-v3";
import type { PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core/public-audit-performance-measurement-v1";
import type { ActiveFinding, ScoreCapReason } from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import type { PublicAuditFindingV1 } from "@desarrolloseguro/core";
import type { PublicAuditScoreV3PublicationSource } from "./public-audit-v2-score-v3-publication.js";

/** Resultado de grupo de la rúbrica con la gravedad y los hallazgos que necesita el tope. */
export type PublicAuditScoreV3RubricGroupInput = PublicAuditDimensionRubricGroupV3 & {
  readonly severity: "none" | "low" | "moderate" | "grave" | "critical";
  readonly findingIds: readonly string[];
};

/** Regla cuyo hallazgo acreditado y grave o crítico puede activar el tope L1 (39 o 50, según la etapa publicada). */
export const CAP_TRIGGER_CAUSAL_RULE_V3 = "tracker_storage_before_choice_v1";

export type PublicAuditV2ScoreV3SourceInput = {
  readonly factGroups: readonly PublicAuditDimensionFactGroupV3[];
  readonly rubricGroups: readonly PublicAuditScoreV3RubricGroupInput[];
  /** Filas de rendimiento del informe. Ausentes: la dimensión de rendimiento no se evalúa. */
  readonly performanceMeasurements?: readonly PublicAuditPerformanceMeasurementV1[];
  /** Estado de la etapa de consentimiento publicada. Ausente: `indeterminate`. Se pasa a la nota sin traducción. */
  readonly consentStage?: StageState;
  /**
   * Motivo publicado de la etapa de consentimiento (SEC4W-6). Lo necesita el tope L1 para comprobar la ausencia de
   * mecanismo visible. Ausente: el tope L1 no se verifica y no se aplica.
   */
  readonly consentStageMotive?: PublishedConsentStageMotiveV2;
  /** Señal interna de la etapa de ausencia (spec T5c, «Señal interna»). Ausente o `null`: no determinable. */
  readonly nonExemptCookiesBeforeChoice?: boolean | null;
  /**
   * `true` si la observación posterior al rechazo se obtuvo (el rechazo se aplicó y se leyó). Ausente o `false`: los
   * controles posteriores al rechazo no se evaluaron. Nunca se supone evaluado lo que nadie observó.
   */
  readonly afterRejectObserved?: boolean;
  /** Hallazgos del informe. Ausentes: no se aplican topes técnicos. */
  readonly findings?: readonly PublicAuditFindingV1[];
  /**
   * Hallazgos de certificado TLS que cumplen las condiciones del tope (dictamen 24 §1.3). Ausente o vacío: el hallazgo
   * `tls_certificate_expired` se publica sin tope.
   */
  readonly tlsCapEligibleFindingIds?: readonly string[];
};

/** Código de hallazgo técnico acreditado que limita la nota, y su motivo de tope. */
const TECHNICAL_CAP_BY_FINDING_CODE: ReadonlyMap<string, ScoreCapReason> = new Map([
  ["tls_certificate_expired", "tls_certificate_expired"],
  ["https_redirect_missing", "https_redirect_missing"],
]);

export function buildPublicAuditScoreV3PublicationSource(
  input: PublicAuditV2ScoreV3SourceInput,
): PublicAuditScoreV3PublicationSource {
  const privacyAndLegal = calculatePublicAuditDimensionScoresV3({
    factGroups: input.factGroups,
    rubricGroups: input.rubricGroups,
  });
  const dimensionsHonest = honestDimensions(privacyAndLegal, input);
  const performance: DimensionState = input.performanceMeasurements === undefined
    ? { status: "not_evaluated" }
    : performanceDimensionV3(input.performanceMeasurements);
  const nonExemptCookiesBeforeChoice = input.nonExemptCookiesBeforeChoice ?? null;
  // SEC4W-7: el motivo del tope L1 (39 o 50) lo decide la etapa publicada con su comprobación; sin etapa o motivo, no hay tope.
  const l1Reason = input.consentStage === undefined || input.consentStageMotive === undefined
    ? null
    : l1CapReasonV3({ status: input.consentStage, motive: input.consentStageMotive }, nonExemptCookiesBeforeChoice);
  return {
    dimensions: { privacy: dimensionsHonest.privacy, legal: dimensionsHonest.legal, performance },
    consentStage: input.consentStage ?? "indeterminate",
    nonExemptCookiesBeforeChoice,
    activeFindings: [
      ...(l1Reason === null ? [] : capFindings(input.factGroups, input.rubricGroups, l1Reason)),
      ...technicalCapFindings(input.findings ?? [], new Set(input.tlsCapEligibleFindingIds ?? [])),
    ],
  };
}

/** Cobertura mínima de controles evaluados dentro de una dimensión (dictamen 41 §6: 50 % del peso de la dimensión). */
const MIN_DIMENSION_CONTROL_SHARE = 0.5;
/** Mínimo de controles independientes evaluados para puntuar Cumplimiento legal (dictamen 41 §6). */
const MIN_LEGAL_CONTROLS = 2;

/**
 * Solo suma lo que se observó y dio resultado. «Sin hallazgo» no es «comprobado y correcto»: la puntuación por
 * penalizaciones (100 menos lo que resta) solo se publica si los controles de la dimensión se evaluaron.
 * - Privacidad: 4 controles (identificador antes de elegir; identificador, identificador acreditado y petición tras el
 *   rechazo). Los tres posteriores al rechazo se evalúan si el rechazo se observó o si no hay nada que rechazar.
 * - Cumplimiento legal (dictamen 40 P9 y 41 §6): consentimiento no observado ⇒ «No evaluada». Con consentimiento resuelto,
 *   3 controles (almacenamiento antes de elegir, regla de ausencia de aviso y almacenamiento tras el rechazo); hacen
 *   falta al menos 2 evaluados y el 50 % de la dimensión.
 */
function honestDimensions(
  scored: { privacy: DimensionState; legal: DimensionState },
  input: PublicAuditV2ScoreV3SourceInput,
): { privacy: DimensionState; legal: DimensionState } {
  const consent = input.consentStage ?? "indeterminate";
  const consentResolved = consent === "applicable" || consent === "not_applicable";
  const afterRejectEvaluated = input.afterRejectObserved === true || consent === "not_applicable";
  const privacyEvaluated = 1 + (afterRejectEvaluated ? 3 : 0);
  const legalEvaluated = 1 + (consentResolved ? 1 : 0) + (afterRejectEvaluated ? 1 : 0);
  const privacyOk = privacyEvaluated / 4 >= MIN_DIMENSION_CONTROL_SHARE;
  const legalOk = consentResolved && legalEvaluated >= MIN_LEGAL_CONTROLS && legalEvaluated / 3 >= MIN_DIMENSION_CONTROL_SHARE;
  // Un control que falló y se acreditó sí se observó: una penalización acreditada mantiene la dimensión puntuada.
  return {
    privacy: privacyOk || hasPenalty(scored.privacy) ? scored.privacy : { status: "not_evaluated" },
    legal: legalOk || hasPenalty(scored.legal) ? scored.legal : { status: "not_evaluated" },
  };
}

function hasPenalty(state: DimensionState): boolean {
  return state.status === "scored" && state.score < 100;
}

/** Hallazgos con tope: instalación previa acreditada de gravedad grave o crítica. Sin ellos no hay tope. */
function technicalCapFindings(
  findings: readonly PublicAuditFindingV1[],
  tlsCapEligible: ReadonlySet<string>,
): ActiveFinding[] {
  const active: ActiveFinding[] = [];
  for (const finding of findings) {
    if (finding.status !== "accredited" || (finding.severity !== "grave" && finding.severity !== "critical")) continue;
    const capReason = TECHNICAL_CAP_BY_FINDING_CODE.get(finding.findingCode);
    if (capReason === undefined) continue;
    if (capReason === "tls_certificate_expired" && !tlsCapEligible.has(finding.findingId)) continue;
    active.push({ findingRef: finding.findingId, capReason });
  }
  return active;
}

function capFindings(
  factGroups: PublicAuditV2ScoreV3SourceInput["factGroups"],
  rubricGroups: readonly PublicAuditScoreV3RubricGroupInput[],
  capReason: L1CapReasonV3,
): ActiveFinding[] {
  const rubricByRef = new Map(rubricGroups.map((group) => [group.factGroupRef, group]));
  const findings: ActiveFinding[] = [];
  for (const group of factGroups) {
    if (group.causalRuleRef !== CAP_TRIGGER_CAUSAL_RULE_V3) continue;
    const rubricGroup = rubricByRef.get(group.factGroupRef);
    if (rubricGroup === undefined || (rubricGroup.severity !== "grave" && rubricGroup.severity !== "critical")) continue;
    const findingRef = [...rubricGroup.findingIds].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))[0];
    if (findingRef === undefined) throw new Error("public_audit_score_v3_cap_finding_missing");
    findings.push({ findingRef, capReason });
  }
  return findings;
}
