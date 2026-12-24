import { resolvePublicAuditFindingCopyV1, resolvePublicAuditSummaryCopyV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import {
  isPublishedScoreRankingEligibleV2,
  PUBLIC_AUDIT_SCORE_V3_METHODOLOGY_VERSION,
} from "@desarrolloseguro/core/public-audit-published-score-v3-v2";
import {
  buildPublicAuditProvisionalHttpNoteTextV1,
  evaluatePublicAuditProvisionalHttpNoteForReportV1,
} from "@desarrolloseguro/core/public-audit-provisional-http-note-v1";
import { SCORE_V3_COPY, isScoreCapValue, type ScoreCapValue } from "../../copy/score-v3-copy.js";
import { FINDING_SEVERITY_LABEL, formatAuditDate, getCauseLabel, getStageLabel } from "../public-audit-report-copy.js";
import { legalFindingCardId } from "./legal-finding-card-id.js";
import { technicalFindingCardId } from "./technical-finding-card-id.js";
import { getScoreReasonLabel } from "../public-audit-report-score-reason.js";
import type { PublicAuditReport } from "../report-block.js";
import { PERFORMANCE_APPROVED_COPY } from "../../copy/performance-copy.js";
import type { DimensionCauses, PublishedDimensions } from "./dimension-summary-model.js";
import { selectBlockingObservations, type BlockingObservation } from "./blocking-observations.js";

export type VerdictScore =
  | {
    readonly kind: "scored";
    readonly value: number;
    /** `previous`: informe sin `scoreV3`, calculado con una versión anterior de la metodología (dictamen 16, D4). */
    readonly methodology: "current" | "previous";
    /** Solo con `scoreV3`: la nota se calculó con las comprobaciones evaluables (dictamen 16, D6). */
    readonly provisional: boolean;
  }
  | { readonly kind: "unavailable"; readonly reason: string; readonly stage: string | null; readonly cause: string | null; readonly blocking: readonly BlockingObservation[] };

export type VerdictCap = { readonly key: string; readonly label: string; readonly groupTitles: readonly string[] };

/** Tarjeta del informe a la que lleva el control del tope: hallazgo legal acreditado o hecho técnico acreditado. */
export type CapFindingTarget = { readonly kind: "legal" | "technical"; readonly cardId: string };

export type VerdictModel = {
  readonly hostname: string;
  /** Destino final distinto del dominio solicitado, o `null` si no hay nada que añadir. */
  readonly destination: { readonly kind: "final"; readonly hostname: string } | { readonly kind: "unknown" } | null;
  readonly observedAt: string;
  readonly status: PublicAuditReport["status"];
  /** Resumen por nivel; `null` con `confirmed_legal_violation`: no va junto a la nota (dictamen 16, D3; T6-1e). */
  readonly summary: { readonly title: string; readonly description: string } | null;
  readonly score: VerdictScore;
  readonly counts: { readonly legal: number; readonly pending: number; readonly unmeasured: number };
  readonly caps: readonly VerdictCap[];
  /** Tope de nota (39 o 50) que se explica con el literal D3; `null` si no hay tope. */
  readonly capValue: ScoreCapValue | null;
  /** D1: «N de M comprobaciones resueltas.»; solo con `scoreV3` y nota numérica. */
  readonly coverage: { readonly resolved: number; readonly total: number } | null;
  /** Tarjeta que origina el tope, solo si el informe la pinta; `null` si no hay control que mostrar. */
  readonly capFindingTarget: CapFindingTarget | null;
  /** Literal de nota provisional por HTTP sin cifrar en informe incompleto (T1); `null` si no aplica. */
  readonly provisionalHttpNote: string | null;
  /** T1 (dictamen 25): con aviso provisional la cifra no se muestra; el estado y la cobertura sí. */
  readonly scoreHidden: boolean;
  /** `false` solo si el propio informe contradice la regla del dictamen n.º 30 (`followsProvisionalRule`). */
  readonly followsProvisionalRule: boolean;
  /** Dictamen n.º 30: nota provisional y exactamente una de las dos mediciones de rendimiento sin obtener. */
  readonly missingPerformanceMeasurement: boolean;
  /** `false` si la cifra no puede entrar en rankings, comparativas ni medias (`isPublishedScoreRankingEligibleV2`). */
  readonly rankingEligible: boolean;
  /** Notas por parte (T5c) si el informe las publica y la cifra no está oculta; `null` en el resto de casos. */
  readonly dimensions: PublishedDimensions | null;
  /** Motivos que el informe trae para las partes «no evaluada» (spec de UI 6.4). */
  readonly dimensionCauses: DimensionCauses;
};

/** Hay cifra de nota a la vista: sin ella no se pinta nada que la explique o la limite (spec de UI 11.3). */
export function showsScoreFigure({ score, scoreHidden }: VerdictModel): boolean {
  return score.kind === "scored" && !scoreHidden;
}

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
    blocking: selectBlockingObservations(report),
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

/**
 * El control del tope solo existe si el hallazgo referido se pinta como tarjeta: legal acreditado, o técnico acreditado
 * (dentro del plegable de hechos técnicos). Un hallazgo pendiente o inexistente no es destino.
 */
function selectCapFindingTarget(report: PublicAuditReport, capValue: ScoreCapValue | null): CapFindingTarget | null {
  const scoreV3 = "scoreV3" in report ? report.scoreV3 : undefined;
  const ref = scoreV3?.appliedCapFindingRef ?? null;
  if (capValue === null || ref === null) return null;
  const finding = report.findings.find(({ findingId, status }) => findingId === ref && status === "accredited");
  if (finding === undefined) return null;
  return finding.classification === "legal"
    ? { kind: "legal", cardId: legalFindingCardId(ref) }
    : { kind: "technical", cardId: technicalFindingCardId(ref) };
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
      groupTitles: findings.map((finding) => resolvePublicAuditFindingCopyV1(finding.findingCode, finding.acceptedVersions).title),
    };
  });
}

function isProvisionalityAware(report: PublicAuditReport): boolean {
  return "scoreV3" in report && report.scoreV3?.methodologyVersion === PUBLIC_AUDIT_SCORE_V3_METHODOLOGY_VERSION;
}

/**
 * La provisionalidad la pudo causar el rendimiento (dictamen n.º 30): el informe trae la versión de metodología o, si la
 * API no la sirve, publica la dimensión de rendimiento «no evaluada». Los informes anteriores no publican dimensiones.
 */
function countsPerformanceAsProvisionalCause(report: PublicAuditReport): boolean {
  if (isProvisionalityAware(report)) return true;
  return "scoreV3" in report && report.scoreV3?.dimensions?.performance.status === "not_evaluated";
}

/**
 * Exactamente una de las dos mediciones de rendimiento sin obtener en una nota provisional por esa regla. Los perfiles no
 * declaran «No aplica»: ambos corresponden siempre.
 */
function isMissingOnePerformanceMeasurement(report: PublicAuditReport, score: VerdictScore): boolean {
  if (score.kind !== "scored" || !score.provisional || !countsPerformanceAsProvisionalCause(report) || !("performanceMeasurements" in report)) return false;
  return report.performanceMeasurements?.filter(({ status }) => status !== "measured").length === 1;
}

/** B3 del dictamen 18 para el presupuesto agotado; B4 (`not_measured_failed`) no aporta motivo y no se repite. */
function selectDimensionCauses(report: PublicAuditReport): DimensionCauses {
  if (!("performanceMeasurements" in report)) return {};
  const budget = report.performanceMeasurements?.some(({ status }) => status === "not_measured_budget") ?? false;
  return budget ? { performance: [PERFORMANCE_APPROVED_COPY.causeBudget] } : {};
}

/**
 * Decide el explicativo de las notas por parte con datos que ya sirve cualquier versión de la API: una nota publicada como
 * definitiva con una parte «no evaluada» se calculó con la regla anterior. Todo cálculo vigente la marca provisional.
 */
function followsProvisionalRule(score: VerdictScore, dimensions: PublishedDimensions | null): boolean {
  if (score.kind !== "scored" || score.provisional || dimensions === null) return true;
  return Object.values(dimensions).every(({ status }) => status !== "not_evaluated");
}

/** Presentador puro de la cabecera y el veredicto: todo sale del DTO publicado, nada se inventa. */
export function selectVerdict(report: PublicAuditReport): VerdictModel {
  const modelAdvisories = "modelAdvisories" in report ? report.modelAdvisories.length : 0;
  const score = selectScore(report);
  const capValue = selectCapValue(report, score);
  const provisionalHttpNoteApplies = evaluatePublicAuditProvisionalHttpNoteForReportV1(report);
  const dimensions = provisionalHttpNoteApplies ? null : ("scoreV3" in report ? report.scoreV3?.dimensions ?? null : null);
  return {
    hostname: report.hostname,
    destination: selectDestination(report),
    observedAt: formatAuditDate(report.completedAt),
    status: report.status,
    summary: report.summaryCode === "confirmed_legal_violation" ? null : resolvePublicAuditSummaryCopyV1(report.summaryCode),
    score,
    counts: {
      legal: report.findings.filter(({ status, classification }) => status === "accredited" && classification === "legal").length,
      pending: report.findings.filter(({ status }) => status === "candidate").length + modelAdvisories,
      unmeasured: report.coverage.unobserved.length,
    },
    caps: selectCaps(report),
    capValue,
    coverage: selectCoverage(report, score),
    capFindingTarget: selectCapFindingTarget(report, capValue),
    provisionalHttpNote: buildPublicAuditProvisionalHttpNoteTextV1(provisionalHttpNoteApplies),
    scoreHidden: provisionalHttpNoteApplies,
    followsProvisionalRule: followsProvisionalRule(score, dimensions),
    missingPerformanceMeasurement: isMissingOnePerformanceMeasurement(report, score),
    rankingEligible: isPublishedScoreRankingEligibleV2({
      score: score.kind === "scored" ? score.value : null,
      provisional: score.kind === "scored" && score.provisional,
      provisionalHttpNote: provisionalHttpNoteApplies,
    }),
    dimensions,
    dimensionCauses: selectDimensionCauses(report),
  };
}
