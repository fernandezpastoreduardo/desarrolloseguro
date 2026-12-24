import type { FormEvent } from "react";
import {
  HISTORY_VIEW_COPY,
  historyEmptyHeading,
  historyLoadingText,
  historyResultsHeading,
} from "./copy/history-view-copy.js";
import { presentHistoryEntry } from "./public-audit-v2-history-presenter.js";
import type { PublicAuditV2HistoryEntry } from "./public-audit-v2-api.js";
import { PUBLIC_AUDIT_V2_ROUTE } from "./public-audit-v2-routes.js";
import { ReportChip } from "./ui/report-chip.js";
import { Pictogram } from "./ui/pictogram.js";
import "./public-audit-v2-history-view.scss";

const HISTORY_LIMIT = 12;

export type HistoryViewState =
  | { kind: "idle" }
  | { kind: "loading"; hostname: string }
  | { kind: "ready"; hostname: string; entries: PublicAuditV2HistoryEntry[] }
  | { kind: "error"; message: string };

export type PublicAuditV2HistoryViewProps = {
  state: HistoryViewState;
  hostname: string;
  onHostnameChange: (value: string) => void;
  onSubmit: () => void;
};

/** Vista «Consultar historial» (D-UI-10): propia, con su h1; no es un ancla de otra vista. */
export function PublicAuditV2HistoryView({ state, hostname, onHostnameChange, onSubmit }: PublicAuditV2HistoryViewProps) {
  const loading = state.kind === "loading";
  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <main className="ds-audit-v2 ds-history" aria-labelledby="ds-audit-v2-heading">
      <div className="ds-history__content">
        <header>
          <p className="ds-history__eyebrow">{HISTORY_VIEW_COPY.eyebrow}</p>
          <h1 id="ds-audit-v2-heading">{HISTORY_VIEW_COPY.title}</h1>
          <p className="ds-history__lead">{HISTORY_VIEW_COPY.lead}</p>
        </header>

        <form className="ds-history__form" onSubmit={submit} noValidate>
          <label htmlFor="ds-history-hostname">{HISTORY_VIEW_COPY.domainLabel}</label>
          <input
            autoComplete="url"
            id="ds-history-hostname"
            inputMode="url"
            name="hostname"
            onChange={(event) => onHostnameChange(event.currentTarget.value)}
            placeholder="example.org"
            required
            type="text"
            value={hostname}
          />
          <div className="ds-history__actions">
            <button type="submit" disabled={loading}>
              {loading ? HISTORY_VIEW_COPY.submitting : HISTORY_VIEW_COPY.submit}
            </button>
            <a href={PUBLIC_AUDIT_V2_ROUTE}>{HISTORY_VIEW_COPY.requestLink}</a>
          </div>
        </form>

        {state.kind === "loading" && (
          <p className="ds-history__feedback" role="status" aria-live="polite">{historyLoadingText(state.hostname)}</p>
        )}
        {state.kind === "error" && (
          <p className="ds-history__feedback ds-history__feedback--error" role="alert">{state.message}</p>
        )}
        {state.kind === "ready" && <HistoryResults hostname={state.hostname} entries={state.entries} />}
      </div>
    </main>
  );
}

function HistoryResults({ hostname, entries }: { hostname: string; entries: PublicAuditV2HistoryEntry[] }) {
  if (entries.length === 0) {
    return (
      <section className="ds-history__empty" aria-labelledby="ds-history-results-heading">
        <Pictogram name="empty" />
        <div>
          <h2 id="ds-history-results-heading">{historyEmptyHeading(hostname)}</h2>
          <p>{HISTORY_VIEW_COPY.emptyHint}</p>
          <p><a className="ds-history__cta" href={PUBLIC_AUDIT_V2_ROUTE}>{HISTORY_VIEW_COPY.emptyAction}</a></p>
        </div>
      </section>
    );
  }
  return (
    <section className="ds-history__results" aria-labelledby="ds-history-results-heading">
      <h2 id="ds-history-results-heading">{historyResultsHeading(hostname)}</h2>
      <ul aria-label={historyResultsHeading(hostname)}>
        {entries.slice(0, HISTORY_LIMIT).map((entry) => {
          const view = presentHistoryEntry(entry);
          return (
            <li key={view.key}>
              <div>
                <a href={view.href}>{view.title}</a>
                <p className="ds-history__status">{view.statusLabel}</p>
              </div>
              <div className="ds-history__score-cell">
                <span className={view.hasScore ? "ds-history__score" : "ds-history__score ds-history__score--none"}>{view.scoreText}</span>
                {view.provisionalChip !== null && <ReportChip tone="warn" icon="warn">{view.provisionalChip}</ReportChip>}
                {view.methodologyChip !== null && <ReportChip tone="na" icon="dot">{view.methodologyChip}</ReportChip>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
