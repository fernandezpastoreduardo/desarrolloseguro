import { resolvePublicAuditFindingCopyV1, resolvePublicAuditSummaryCopyV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import { FINDING_SEVERITY_LABEL, formatAuditDate, getCauseLabel, getStageLabel } from "../public-audit-report-copy.js";
import { getScoreReasonLabel } from "../public-audit-report-score-reason.js";
import type { PublicAuditReport } from "../report-block.js";

export type VerdictScore =
  | { readonly kind: "scored"; readonly value: number }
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
  /** Algún límite procede de un incumplimiento legal acreditado. */
  readonly capsFromLegal: boolean;
};

function selectDestination(report: PublicAuditReport): VerdictModel["destination"] {
  if (report.finalHostname !== null && report.finalHostname !== report.hostname) return { kind: "final", hostname: report.finalHostname };
  if (report.policyVersion === "public-audit-published-report-v2" && report.finalHostname === null) return { kind: "unknown" };
  return null;
}

function selectScore(report: PublicAuditReport): VerdictScore {
  const { value, state } = report.score;
  if (state === "scored" && typeof value === "number" && report.coverage.essentialObservationStatus === "complete") {
    return { kind: "scored", value };
  }
  const gap = report.coverage.unobserved[0];
  const failedStage = report.timeline.find((item) => item.state === "failed" || item.state === "incomplete");
  const stage = gap?.stage ?? failedStage?.stage;
  const cause = gap?.causeCode ?? failedStage?.causeCode;
  return {
    kind: "unavailable",
    reason: getScoreReasonLabel(report.score.reasonCodes[0], report.coverage.essentialObservationStatus),
    stage: stage ? getStageLabel(stage) : null,
    cause: cause ? getCauseLabel(cause) : null,
  };
}

function selectCaps(report: PublicAuditReport): Pick<VerdictModel, "caps" | "capsFromLegal"> {
  if (report.policyVersion !== "public-audit-published-report-v2") return { caps: [], capsFromLegal: false };
  let capsFromLegal = false;
  const caps = report.score.severityCaps.map((cap): VerdictCap => {
    const group = report.rubric.groups.find(({ factGroupRef }) => factGroupRef === cap.factGroupRef);
    const findings = (group?.findingIds ?? []).flatMap((findingId) => report.findings.find((finding) => finding.findingId === findingId) ?? []);
    if (findings.some(({ classification }) => classification === "legal")) capsFromLegal = true;
    return {
      key: cap.factGroupRef,
      label: `${FINDING_SEVERITY_LABEL} ${cap.severity === "critical" ? "crítica" : "grave"}: máximo ${cap.maximum}/100.`,
      groupTitles: findings.map(({ findingCode }) => resolvePublicAuditFindingCopyV1(findingCode).title),
    };
  });
  return { caps, capsFromLegal };
}

/** Presentador puro de la cabecera y el veredicto: todo sale del DTO publicado, nada se inventa. */
export function selectVerdict(report: PublicAuditReport): VerdictModel {
  const modelAdvisories = "modelAdvisories" in report ? report.modelAdvisories.length : 0;
  return {
    hostname: report.hostname,
    destination: selectDestination(report),
    observedAt: formatAuditDate(report.completedAt),
    status: report.status,
    summary: resolvePublicAuditSummaryCopyV1(report.summaryCode),
    score: selectScore(report),
    counts: {
      legal: report.findings.filter(({ status, classification }) => status === "accredited" && classification === "legal").length,
      pending: report.findings.filter(({ status }) => status === "candidate").length + modelAdvisories,
      unmeasured: report.coverage.unobserved.length,
    },
    ...selectCaps(report),
  };
}
