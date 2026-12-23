import type { PublicAuditV2HistoryEntry } from "../public-audit-v2-api.js";
import { REPORT_STATE_COPY } from "./report-state-copy.js";

/** Textos de la vista «Consultar historial» (lámina UI-0, copy aprobado). */
export const HISTORY_VIEW_COPY = {
  eyebrow: "Informes anteriores",
  title: "Consulta el historial de una web",
  lead: "Escribe un dominio y verás los informes que ya existen, del más reciente al más antiguo.",
  domainLabel: "Dominio",
  submit: "Buscar informes",
  submitting: "Buscando…",
  requestLink: "Solicitar un análisis nuevo",
  emptyAction: "Solicitar análisis",
  emptyHint: "Puedes pedir el primero: tarda unos minutos y se abre solo al terminar.",
  noScoreReason: "no se pudo comprobar lo suficiente",
} as const;

export const historyLoadingText = (hostname: string): string => `Consultando el historial de ${hostname}…`;
export const historyResultsHeading = (hostname: string): string => `Informes de ${hostname}`;
export const historyEmptyHeading = (hostname: string): string => `Todavía no hay informes de ${hostname}`;
export const historyEntryTitle = (date: string): string => `Informe del ${date}`;
export const historyScoreText = (score: number): string => `Evaluación global: ${score} de 100`;
/** T1: nota de un informe con aviso provisional por HTTP sin cifrar; marca mínima existente («Provisional», SCORE_V3_COPY). */
export const historyProvisionalScoreText = (score: number): string => `${historyScoreText(score)} · Provisional`;
export const historyNoScoreText = `Sin nota · ${HISTORY_VIEW_COPY.noScoreReason}`;

/** Estado llano de un informe publicado; «failed» reutiliza el rótulo cerrado de §4.4. */
export const HISTORY_STATUS_LABEL: Readonly<Record<PublicAuditV2HistoryEntry["status"], string>> = {
  complete: "Completado",
  incomplete: "Terminado con partes sin comprobar",
  failed: REPORT_STATE_COPY["stage-failed"].label,
};
