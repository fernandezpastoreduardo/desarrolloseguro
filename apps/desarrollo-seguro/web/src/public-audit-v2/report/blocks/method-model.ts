import type { PublicAuditReport } from "../report-block.js";
import { formatAuditDate, getCauseLabel, getStageLabel, getTimelineStateLabel } from "../public-audit-report-copy.js";
import { selectNavigationEvents, type NavigationEventRow } from "./method-navigation-model.js";
import { stageCauseCode } from "./stage-cause.js";
import { selectTwoStorageFactsNote } from "./two-storage-facts.js";

export type MethodModel = {
  interval: string;
  stages: Array<{ stage: string; label: string; state: string; stateLabel: string; cause: string; time: string | null }>;
  redirects: Array<{ key: string; text: string }>;
  navigation: NavigationEventRow[] | null;
  versions: Array<{ name: string; value: string }>;
  /** Solo si el informe publica la fila de Luna (`visualRecognitionMeasurements`); si no, `null` y no se pinta nada. */
  visualRecognition: { criteriaVersion: string } | null;
  /** Explicación de las dos restas por almacenamiento; `null` si el informe no acredita ambos hechos. */
  twoStorageFactsNote: string | null;
};

/** Presentador puro del método: cronología, redirecciones, navegaciones y versiones de reglas y rúbrica. */
export function selectMethod(report: PublicAuditReport): MethodModel {
  const versions = [
    { name: "perfil", value: report.profileVersion },
    { name: "reglas deterministas", value: report.deterministicRulesVersion },
    { name: "rúbrica", value: report.rubricVersion },
    { name: "catálogo de presentación", value: report.presentationCatalogVersion },
  ];
  if (report.policyVersion === "public-audit-published-report-v2") {
    versions.push(
      { name: "agrupación causal", value: report.causalGroupingVersion },
      { name: "navegaciones", value: report.navigationEventsVersion },
    );
  }
  return {
    interval: `${formatAuditDate(report.startedAt)} – ${formatAuditDate(report.completedAt)} UTC`,
    stages: report.timeline.map((item) => ({
      stage: item.stage,
      label: getStageLabel(item.stage),
      state: item.state,
      stateLabel: getTimelineStateLabel(item.state),
      cause: causeOf(report, item),
      time: item.startedAt && item.completedAt ? `De ${formatAuditDate(item.startedAt)} a ${formatAuditDate(item.completedAt)}` : null,
    })),
    redirects: report.redirectChain.map((redirect, index) => ({
      key: `${redirect.fromHostname}:${redirect.toHostname}:${redirect.statusCode}:${index}`,
      text: `Redirección observada: ${redirect.fromHostname} → ${redirect.toHostname} (HTTP ${redirect.statusCode})`,
    })),
    navigation: selectNavigationEvents(report),
    versions,
    visualRecognition: selectVisualRecognition(report),
    twoStorageFactsNote: selectTwoStorageFactsNote(report),
  };
}

/** La causa de la etapa y, en la captura, la de una portada cuya carga agotó la espera (dictamen 16, C4). */
function causeOf(report: PublicAuditReport, stage: PublicAuditReport["timeline"][number]): string {
  const loadCause = stage.stage === "capture" && "pageLoadCauseCode" in report ? report.pageLoadCauseCode : undefined;
  return [stageCauseCode(stage), loadCause].map(getCauseLabel).filter(Boolean).join(" ");
}

function selectVisualRecognition(report: PublicAuditReport): MethodModel["visualRecognition"] {
  if (!("visualRecognitionMeasurements" in report)) return null;
  const row = report.visualRecognitionMeasurements?.[0];
  return row === undefined ? null : { criteriaVersion: row.criteriaVersion };
}
