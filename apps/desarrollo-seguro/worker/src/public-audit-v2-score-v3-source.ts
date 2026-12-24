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
 * - topes: solo el de instalación previa de cookies con mecanismo visible o resultado indeterminado (50, dictamen #10 §3)
 *   sobre grupos `tracker_storage_before_choice_v1` acreditados con gravedad grave o crítica. Es el único disparador
 *   verificable en el MVP: el de 39 (ausencia de aviso) queda fuera. El hallazgo que lo activa se publica por referencia.
 *   SEC4W-6 (dictamen 37 p.1, dictamen 39 §5): el tope L1 solo se aplica con la comprobación de `l1CapVerifiedV3`
 *   (ausencia de mecanismo visible y reproducibilidad). Sin ella el hallazgo cuenta en la dimensión y no limita la nota.
 *   «Política de cookies no localizada» no es ausencia de mecanismo visible.
 */
import type { DimensionState, StageState } from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import type { PublishedConsentStageMotiveV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { l1CapVerifiedV3 } from "./public-audit-l1-cap-verification-v3.js";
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

/** Regla cuyo hallazgo acreditado y grave o crítico activa el tope de 50 en el MVP. */
export const CAP_TRIGGER_CAUSAL_RULE_V3 = "tracker_storage_before_choice_v1";
/** Motivo de tope del dictamen #10 §3 para instalación con mecanismo visible o indeterminado. */
export const CAP_TRIGGER_REASON_V3 = "non_exempt_installation_visible_or_indeterminate" as const;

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
  const performance: DimensionState = input.performanceMeasurements === undefined
    ? { status: "not_evaluated" }
    : performanceDimensionV3(input.performanceMeasurements);
  const nonExemptCookiesBeforeChoice = input.nonExemptCookiesBeforeChoice ?? null;
  // SEC4W-6: el tope L1 exige la comprobación de ausencia de mecanismo visible y reproducibilidad; si no, no limita la nota.
  const l1Verified = input.consentStage !== undefined && input.consentStageMotive !== undefined && l1CapVerifiedV3(
    { status: input.consentStage, motive: input.consentStageMotive },
    nonExemptCookiesBeforeChoice,
  );
  return {
    dimensions: { privacy: privacyAndLegal.privacy, legal: privacyAndLegal.legal, performance },
    consentStage: input.consentStage ?? "indeterminate",
    nonExemptCookiesBeforeChoice,
    activeFindings: [
      ...(l1Verified ? capFindings(input.factGroups, input.rubricGroups) : []),
      ...technicalCapFindings(input.findings ?? [], new Set(input.tlsCapEligibleFindingIds ?? [])),
    ],
  };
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
): ActiveFinding[] {
  const rubricByRef = new Map(rubricGroups.map((group) => [group.factGroupRef, group]));
  const findings: ActiveFinding[] = [];
  for (const group of factGroups) {
    if (group.causalRuleRef !== CAP_TRIGGER_CAUSAL_RULE_V3) continue;
    const rubricGroup = rubricByRef.get(group.factGroupRef);
    if (rubricGroup === undefined || (rubricGroup.severity !== "grave" && rubricGroup.severity !== "critical")) continue;
    const findingRef = [...rubricGroup.findingIds].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))[0];
    if (findingRef === undefined) throw new Error("public_audit_score_v3_cap_finding_missing");
    findings.push({ findingRef, capReason: CAP_TRIGGER_REASON_V3 });
  }
  return findings;
}
