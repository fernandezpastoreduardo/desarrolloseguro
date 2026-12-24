import { SCORE_V3_COPY } from "./copy/score-v3-copy.js";
import {
  HISTORY_STATUS_LABEL,
  historyEntryTitle,
  historyNoScoreText,
  historyProvisionalNoScoreText,
  historyScoreText,
} from "./copy/history-view-copy.js";
import type { PublicAuditV2HistoryEntry } from "./public-audit-v2-api.js";
import { buildReportHref } from "./public-audit-v2-routes.js";

export type HistoryEntryView = {
  readonly key: string;
  readonly href: string;
  readonly title: string;
  readonly statusLabel: string;
  readonly scoreText: string;
  readonly hasScore: boolean;
  /** T6-1b: «Metodología anterior» solo con nota de una versión anterior; en cualquier otro caso, `null`. */
  readonly methodologyChip: string | null;
  /** «Provisional» junto a la cifra; `null` sin cifra, con nota definitiva o si el aviso HTTP ya la sustituye. */
  readonly provisionalChip: string | null;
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
    scoreText: entry.score === null
      ? historyNoScoreText
      : entry.provisionalHttpNote ? historyProvisionalNoScoreText : historyScoreText(entry.score),
    hasScore,
    // methodology «previous» sin nota: no se pinta (pendiente de confirmar, spec §12 T6-1b).
    methodologyChip: hasScore && entry.methodology === "previous" ? SCORE_V3_COPY.previousMethodologyLabel : null,
    provisionalChip: hasScore && entry.provisional && !entry.provisionalHttpNote ? SCORE_V3_COPY.provisionalLabel : null,
  };
}
