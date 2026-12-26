import type { PublicAuditReport } from "../report-block.js";
import { getCauseLabel, getReportLimitationLabel, getLimitationScopeLabel, getPhaseLabel, getStageLabel, getTimelineStateLabel } from "../public-audit-report-copy.js";
import type { ReportStateId } from "../../copy/report-state-copy.js";
import { ASSISTED_ANALYSIS_NOT_AVAILABLE, isAssistedAnalysisSkipped } from "./stage-cause.js";

export type CoverageGap = {
  key: string;
  /** Fase con su estado, p. ej. «Captura: Incompleta». */
  label: string;
  tone: "warn" | "na";
  controlId: string;
  cause: string;
};

export type CoverageModel = {
  measured: string[];
  gaps: CoverageGap[];
  observedControlCount: number;
  essentialLabel: string;
  state: ReportStateId;
  /** Todas las fases de la cronología completas: solo entonces se puede decir que ninguna quedó a medias. */
  allStagesComplete: boolean;
  limitations: Array<{ key: string; label: string; scope: string | null }>;
};

const ESSENTIAL: Record<PublicAuditReport["coverage"]["essentialObservationStatus"], { label: string; state: ReportStateId }> = {
  complete: { label: "Observaciones esenciales completas", state: "measured" },
  incomplete: { label: "Faltan observaciones esenciales", state: "incomplete" },
  failed: { label: "Falló una observación esencial", state: "stage-failed" },
};

/** Presentador puro de la cobertura: separa lo medido de lo no medido o incompleto. */
export function selectCoverage(report: PublicAuditReport): CoverageModel {
  const measured = report.timeline.filter((stage) => stage.state === "complete").map((stage) => getStageLabel(stage.stage));
  const gaps: CoverageGap[] = [];
  for (const stage of report.timeline) {
    // El análisis asistido omitido a propósito es un límite conocido, no algo sin medir.
    if (stage.state === "complete" || isAssistedAnalysisSkipped(stage)) continue;
    gaps.push({
      key: `stage:${stage.stage}`,
      label: `${getStageLabel(stage.stage)}: ${getTimelineStateLabel(stage.state)}`,
      tone: stage.state === "incomplete" ? "warn" : "na",
      controlId: "",
      cause: getCauseLabel(stage.causeCode),
    });
  }
  report.coverage.unobserved.forEach((item, index) => {
    if (gaps.some((gap) => gap.key === `stage:${item.stage}` && gap.cause === getCauseLabel(item.causeCode))) {
      const own = gaps.find((gap) => gap.key === `stage:${item.stage}`);
      if (own && own.controlId === "") own.controlId = item.controlId;
      return;
    }
    gaps.push({
      key: `control:${item.controlId}:${index}`,
      label: `${getStageLabel(item.stage)}: No medido`,
      tone: "na",
      controlId: item.controlId,
      cause: getCauseLabel(item.causeCode),
    });
  });
  const essential = ESSENTIAL[report.coverage.essentialObservationStatus];
  return {
    measured,
    gaps,
    observedControlCount: report.coverage.observedControlCount,
    essentialLabel: essential.label,
    state: essential.state,
    allStagesComplete: report.timeline.every((stage) => stage.state === "complete"),
    limitations: [
      ...report.limitations.map((code, index) => {
        const scope = report.diagnostics.limitations.find((item) => item.code === code);
        // Aceptar y retirar se publica con alcance «toda la auditoría»: se nombran las dos fases, que es lo que falta.
        const scopeLabel = code === "accept_withdraw_not_executed_in_version"
          ? `${getPhaseLabel("accepted")} y ${getPhaseLabel("withdrawn")}`
          : scope ? getLimitationScopeLabel(scope) : null;
        return { key: `${code}:${index}`, label: getReportLimitationLabel(report, code), scope: scopeLabel };
      }),
      ...(report.timeline.some(isAssistedAnalysisSkipped)
        ? [{ key: ASSISTED_ANALYSIS_NOT_AVAILABLE, label: getCauseLabel(ASSISTED_ANALYSIS_NOT_AVAILABLE), scope: null }]
        : []),
    ],
  };
}
