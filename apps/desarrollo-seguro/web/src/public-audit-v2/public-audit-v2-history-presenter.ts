import { HISTORY_STATUS_LABEL, historyEntryTitle, historyNoScoreText, historyScoreText } from "./copy/history-view-copy.js";
import type { PublicAuditV2HistoryEntry } from "./public-audit-v2-api.js";
import { buildReportHref } from "./public-audit-v2-routes.js";

export type HistoryEntryView = {
  readonly key: string;
  readonly href: string;
  readonly title: string;
  readonly statusLabel: string;
  readonly scoreText: string;
  readonly hasScore: boolean;
};

const FORMAT = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Madrid",
});

/** Fecha llana con hora de Madrid, p. ej. «19 dic 2026, 10:44». */
export function formatHistoryDate(isoInstant: string): string {
  return FORMAT.format(new Date(isoInstant)).replace(/\./gu, "");
}

/** DTO del historial → modelo de vista. Sin nota nunca se pinta un número. */
export function presentHistoryEntry(entry: PublicAuditV2HistoryEntry): HistoryEntryView {
  const hasScore = entry.score !== null;
  return {
    key: entry.reportId,
    href: buildReportHref(entry.reportId, entry.hostname),
    title: historyEntryTitle(formatHistoryDate(entry.completedAt)),
    statusLabel: HISTORY_STATUS_LABEL[entry.status],
    scoreText: entry.score === null ? historyNoScoreText : historyScoreText(entry.score),
    hasScore,
  };
}
