import type { PublicAuditReport } from "../report-block.js";
import { FINDING_SEVERITY_LABEL, getFindingSeverityLabel } from "../public-audit-report-copy.js";

export type ScoreBasisGroupModel = {
  key: string;
  severityLabel: string;
  consequencePenalty: number;
  distributionLabel: string;
  distributionPenalty: number;
};

export type ScoreBasisModel = {
  /** `null` cuando la rúbrica no pudo producir cifra. */
  groups: ScoreBasisGroupModel[] | null;
  note: string;
};

const NOTE_V2 =
  "Los hechos repetidos dentro de un mismo grupo reciben una sola penalización por su consecuencia más grave. La distribución solo cuenta organizaciones receptoras acreditadas.";
/** Rúbrica V3 (REV2 F1): además de la regla V2, los grupos que comparten las mismas filas de evidencia penalizan una vez. */
const NOTE_V3 =
  "Los hechos repetidos dentro de un mismo grupo reciben una sola penalización por su consecuencia más grave. Los grupos que comparten las mismas filas de evidencia penalizan una sola vez, por la mayor de sus penalizaciones. La distribución solo cuenta organizaciones receptoras acreditadas.";
const NOTE_V1 =
  "Los hechos repetidos dentro de un mismo grupo reciben una sola penalización por su consecuencia más grave. La escala se contabiliza por separado conforme a la rúbrica V1.";

/**
 * Cómo se formó la nota V2, en lenguaje técnico; explica también la ausencia de cifra. Con `scoreV3` o `scoreV4` devuelve `null`: la
 * cifra mostrada (o su ausencia) no sale de la rúbrica V2 y sus penalizaciones la contradirían.
 */
export function selectScoreBasis(report: PublicAuditReport): ScoreBasisModel | null {
  if ("scoreV3" in report && report.scoreV3 !== undefined) return null;
  // DIC40D: con bloque V4 la cifra tampoco sale de la rúbrica V2.
  if ("scoreV4" in report && report.scoreV4 !== undefined) return null;
  // NOTA1: un informe con la nota única no forma su cifra con la rúbrica.
  if (!("score" in report.rubric)) return null;
  return {
    groups: report.rubric.score === null
      ? null
      : report.rubric.groups.map((group) => {
        const isV2 = "distributionPenalty" in group;
        return {
          key: group.factGroupRef,
          severityLabel: `${FINDING_SEVERITY_LABEL}: ${group.severity === "none" ? "ninguna acreditada" : getFindingSeverityLabel(group.severity)}`,
          consequencePenalty: group.consequencePenalty,
          distributionLabel: isV2 ? "Penalización por distribución acreditada" : "Penalización por escala acreditada",
          distributionPenalty: isV2 ? group.distributionPenalty : group.scalePenalty,
        };
      }),
    note: noteFor(report.rubricVersion),
  };
}

function noteFor(rubricVersion: string): string {
  if (rubricVersion === "public-audit-rubric-v3") return NOTE_V3;
  return rubricVersion === "public-audit-rubric-v2" ? NOTE_V2 : NOTE_V1;
}
