import { resolvePublicAuditFindingCopyV1, resolvePublicAuditSummaryCopyV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import { SCORE_V3_COPY, isScoreCapValue, type ScoreCapValue } from "../../copy/score-v3-copy.js";
import { FINDING_SEVERITY_LABEL, formatAuditDate, getCauseLabel, getStageLabel } from "../public-audit-report-copy.js";
import { legalFindingCardId } from "./legal-finding-card-id.js";
import { getScoreReasonLabel } from "../public-audit-report-score-reason.js";
import type { PublicAuditReport } from "../report-block.js";

export type VerdictScore =
  | {
    readonly kind: "scored";
    readonly value: number;
    /** `previous`: informe sin `scoreV3`, calculado con una versión anterior de la metodología (dictamen 16, D4). */
    readonly methodology: "current" | "previous";
    /** Solo con `scoreV3`: la nota se calculó con las comprobaciones evaluables (dictamen 16, D6). */
    readonly provisional: boolean;
  }
  | { readonly kind: "unavailable"; readonly reason: string; readonly stage: string | null; readonly cause: string | null };

export type VerdictCap = { readonly key: string; readonly label: string; readonly groupTitles: readonly string[] };

export type VerdictModel = {
  readonly hostname: string;
  /** Destino final distinto del dominio solicitado, o `null` si no hay nada que añadir. */
  readonly destination: { readonly kind: "final"; readonly hostname: string } | { readonly kind: "unknown" } | null;
  readonly observedAt: string;
  readonly status: PublicAuditReport["status"];
  readonly summary: { readonly title: string; readonly description: string };
  readonly score: VerdictScore;
  readonly counts: { readonly legal: number; readonly pending: number; readonly unmeasured: number };
  readonly caps: readonly VerdictCap[];
  /** Tope de nota (39 o 50) que se explica con el literal D3; `null` si no hay tope. */
  readonly capValue: ScoreCapValue | null;
  /** D1: «N de M comprobaciones resueltas.»; solo con `scoreV3` y nota numérica. */
  readonly coverage: { readonly resolved: number; readonly total: number } | null;
  /** Id de la tarjeta legal que origina el tope, solo si el informe la pinta; `null` si no hay control que mostrar. */
  readonly capFindingTargetId: string | null;
};

function selectDestination(report: PublicAuditReport): VerdictModel["destination"] {
  if (report.finalHostname !== null && report.finalHostname !== report.hostname) return { kind: "final", hostname: report.finalHostname };
  if (report.policyVersion === "public-audit-published-report-v2" && report.finalHostname === null) return { kind: "unknown" };
  return null;
}

function selectUnavailable(report: PublicAuditReport, reason: string): VerdictScore {
  const gap = report.coverage.unobserved[0];
  const failedStage = report.timeline.find((item) => item.state === "failed" || item.state === "incomplete");
  const stage = gap?.stage ?? failedStage?.stage;
  const cause = gap?.causeCode ?? failedStage?.causeCode;
  return {
    kind: "unavailable",
    reason,
    stage: stage ? getStageLabel(stage) : null,
    cause: cause ? getCauseLabel(cause) : null,
  };
}

function selectScore(report: PublicAuditReport): VerdictScore {
  const status = report.coverage.essentialObservationStatus;
  const scoreV3 = "scoreV3" in report ? report.scoreV3 : undefined;
  if (scoreV3 !== undefined) {
    if (scoreV3.score !== null) {
      return { kind: "scored", value: scoreV3.score, methodology: "current", provisional: scoreV3.provisional };
    }
    // `no_evaluable_dimensions` no tiene texto propio aprobado: se usa el respaldo D5 del dictamen 16.
    const reason = scoreV3.unavailableReason === "essential_observation_incomplete"
      ? getScoreReasonLabel("essential_observation_incomplete", status)
      : SCORE_V3_COPY.noScoreFallback;
    return selectUnavailable(report, reason);
  }
  const { value, state } = report.score;
  if (state === "scored" && typeof value === "number" && status === "complete") {
    return { kind: "scored", value, methodology: "previous", provisional: false };
  }
  return selectUnavailable(report, getScoreReasonLabel(report.score.reasonCodes[0], status));
}

function assertCapValue(value: number): ScoreCapValue {
  if (!isScoreCapValue(value)) throw new Error(`Tope de nota no previsto por la metodología: ${value}.`);
  return value;
}

function selectCapValue(report: PublicAuditReport, score: VerdictScore): ScoreCapValue | null {
  const scoreV3 = "scoreV3" in report ? report.scoreV3 : undefined;
  if (scoreV3 !== undefined) return score.kind === "scored" && scoreV3.appliedCap !== null ? assertCapValue(scoreV3.appliedCap) : null;
  if (report.policyVersion !== "public-audit-published-report-v2" || report.score.severityCaps.length === 0) return null;
  return assertCapValue(Math.min(...report.score.severityCaps.map(({ maximum }) => maximum)));
}

function selectCoverage(report: PublicAuditReport, score: VerdictScore): VerdictModel["coverage"] {
  const scoreV3 = "scoreV3" in report ? report.scoreV3 : undefined;
  if (scoreV3 === undefined || score.kind !== "scored") return null;
  return { resolved: scoreV3.resolvedChecks, total: scoreV3.totalChecks };
}

/** El control del tope solo existe si el hallazgo referido se pinta como tarjeta de incumplimiento legal acreditado. */
function selectCapFindingTargetId(report: PublicAuditReport, capValue: ScoreCapValue | null): string | null {
  const scoreV3 = "scoreV3" in report ? report.scoreV3 : undefined;
  const ref = scoreV3?.appliedCapFindingRef ?? null;
  if (capValue === null || ref === null) return null;
  const hasCard = report.findings.some(({ findingId, status, classification }) => findingId === ref && status === "accredited" && classification === "legal");
  return hasCard ? legalFindingCardId(ref) : null;
}

/** Lista de límites por severidad: solo informes V2 sin `scoreV3` (con `scoreV3` el límite es `appliedCap`). */
function selectCaps(report: PublicAuditReport): readonly VerdictCap[] {
  if (report.policyVersion !== "public-audit-published-report-v2" || report.scoreV3 !== undefined) return [];
  return report.score.severityCaps.map((cap): VerdictCap => {
    const group = report.rubric.groups.find(({ factGroupRef }) => factGroupRef === cap.factGroupRef);
    const findings = (group?.findingIds ?? []).flatMap((findingId) => report.findings.find((finding) => finding.findingId === findingId) ?? []);
    return {
      key: cap.factGroupRef,
      label: `${FINDING_SEVERITY_LABEL} ${cap.severity === "critical" ? "crítica" : "grave"}: máximo ${cap.maximum}/100.`,
      groupTitles: findings.map(({ findingCode }) => resolvePublicAuditFindingCopyV1(findingCode).title),
    };
  });
}

/** Presentador puro de la cabecera y el veredicto: todo sale del DTO publicado, nada se inventa. */
export function selectVerdict(report: PublicAuditReport): VerdictModel {
  const modelAdvisories = "modelAdvisories" in report ? report.modelAdvisories.length : 0;
  const score = selectScore(report);
  const capValue = selectCapValue(report, score);
  return {
    hostname: report.hostname,
    destination: selectDestination(report),
    observedAt: formatAuditDate(report.completedAt),
    status: report.status,
    summary: resolvePublicAuditSummaryCopyV1(report.summaryCode),
    score,
    counts: {
      legal: report.findings.filter(({ status, classification }) => status === "accredited" && classification === "legal").length,
      pending: report.findings.filter(({ status }) => status === "candidate").length + modelAdvisories,
      unmeasured: report.coverage.unobserved.length,
    },
    caps: selectCaps(report),
    capValue,
    coverage: selectCoverage(report, score),
    capFindingTargetId: selectCapFindingTargetId(report, capValue),
  };
}
