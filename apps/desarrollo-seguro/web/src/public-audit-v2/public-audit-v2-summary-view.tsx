import type { PublicAuditReportSummaryV1 } from "@desarrolloseguro/core/public-audit-report-summary-v1";
import type { PublicAuditV2LoadedSummary } from "./public-audit-v2-api.js";
import { REPORT_SUMMARY_COPY, REPORT_SUMMARY_EXPLANATION, SUMMARY_PROVISIONAL_NO_SCORE_TEXT, SUMMARY_STATUS_LABEL } from "./copy/report-summary-copy.js";
import { SCORE_V3_COPY } from "./copy/score-v3-copy.js";
import { VERDICT_COPY } from "./copy/verdict-copy.js";
import { formatSummaryDate } from "./summary-date.js";
import { Pictogram } from "./ui/pictogram.js";
import { HISTORIC_REPORT_LABEL } from "./public-audit-v2-api.js";
import { RectificationNotice } from "./report/public-audit-report-rectification-notice.js";
import "./public-audit-v2-summary-view.scss";

/** Vista del enlace de un informe de más de 90 días: resumen, fecha, resultado y huella; ninguna evidencia. */
export function PublicAuditV2SummaryView({ summary }: { summary: PublicAuditV2LoadedSummary }) {
  return (
    <main className="ds-audit-v2 ds-summary" aria-labelledby="ds-audit-v2-heading">
      <div className="ds-audit-v2__content">
        <header className="ds-summary__header">
          <div>
            <p className="ds-summary__eyebrow">{REPORT_SUMMARY_COPY.eyebrow}</p>
            <h1 id="ds-audit-v2-heading" tabIndex={-1}>Resumen del informe de {summary.hostname}</h1>
            <p>{REPORT_SUMMARY_COPY.lead}</p>
          </div>
          <Pictogram name="empty" />
        </header>
        {summary.historic ? <p role="note"><strong>{HISTORIC_REPORT_LABEL}</strong></p> : null}
        {summary.rectifications && <RectificationNotice rectifications={summary.rectifications} />}
        <dl className="ds-summary__facts">
          <div>
            <dt>{REPORT_SUMMARY_COPY.dateLabel}</dt>
            <dd><time dateTime={summary.completedAt}>{formatSummaryDate(summary.completedAt)}</time></dd>
          </div>
          <div>
            <dt>{REPORT_SUMMARY_COPY.resultLabel}</dt>
            <dd><SummaryResult summary={summary} /></dd>
          </div>
          <div>
            <dt>{REPORT_SUMMARY_COPY.statusLabel}</dt>
            <dd>{SUMMARY_STATUS_LABEL[summary.status]}</dd>
          </div>
        </dl>
        <section aria-labelledby="ds-summary-explanation">
          <h2 id="ds-summary-explanation">{REPORT_SUMMARY_COPY.explanationHeading}</h2>
          <p>{REPORT_SUMMARY_EXPLANATION[summary.summaryCode]}</p>
        </section>
        <section aria-labelledby="ds-summary-hash">
          <h2 id="ds-summary-hash">{REPORT_SUMMARY_COPY.hashLabel}</h2>
          <p><code>{summary.reportSha256}</code></p>
          <p>{REPORT_SUMMARY_COPY.hashNote}</p>
        </section>
      </div>
    </main>
  );
}

function SummaryResult({ summary }: { summary: PublicAuditReportSummaryV1 }) {
  if (summary.scoreNote === "provisional_http") return <strong>{SUMMARY_PROVISIONAL_NO_SCORE_TEXT}</strong>;
  if (summary.score === null) return <strong>{SCORE_V3_COPY.noScoreLabel}</strong>;
  return (
    <>
      <strong>{VERDICT_COPY.scoreName}: {summary.score} de 100</strong>
      {summary.scoreNote === "provisional" && <p>{SCORE_V3_COPY.provisionalLabel}. {SCORE_V3_COPY.provisionalShort}</p>}
      {summary.methodology === "previous" && <p>{SCORE_V3_COPY.previousMethodologyLabel}</p>}
      <p>{VERDICT_COPY.scoreExplanation}</p>
    </>
  );
}
