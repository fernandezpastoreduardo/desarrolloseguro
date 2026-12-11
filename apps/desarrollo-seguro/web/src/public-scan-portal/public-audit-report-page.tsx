import { useEffect, useState } from "react";
import {
  PublicAuditApiError,
  publicAuditApi,
  type PublicAuditHistoryEntry,
} from "./public-audit-api.js";
import { PublicAuditReportView } from "./public-audit-report.js";
import "./public-audit-report-page.scss";

type PageState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; report: unknown; history: PublicAuditHistoryEntry[] };

export function PublicAuditReportPage({ reportId }: { reportId: string }) {
  const [state, setState] = useState<PageState>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    setState({ kind: "loading" });
    const expectedHostname = getExpectedHostnameContext();
    void publicAuditApi.loadReport(reportId, expectedHostname)
      .then((report) => {
        if (!active) return;
        setState({ kind: "ready", report, history: [] });
        void publicAuditApi.loadHistory(report.hostname)
          .then((history) => {
            if (active) setState((current) => current.kind === "ready" ? { ...current, history } : current);
          })
          .catch(() => {
            // Optional history never blocks or invalidates the validated report.
          });
      })
      .catch((error: unknown) => {
        if (active) setState({ kind: "error", message: getSafeErrorMessage(error) });
      });
    return () => { active = false; };
  }, [reportId]);

  if (state.kind === "ready") {
    const otherHistory = state.history.filter(({ reportId: historyReportId }) => historyReportId !== reportId);
    return (
      <>
        <PublicAuditReportView report={state.report} />
        {otherHistory.length > 0 && <AuditHistory entries={otherHistory} />}
      </>
    );
  }

  return (
    <main className="ds-audit-report-page" aria-labelledby="public-audit-page-heading">
      <a className="ds-audit-report-page__skip" href="#public-audit-page-content">Saltar al contenido</a>
      <header className="ds-audit-report-page__header">
        <a href="/desarrollo-seguro/" aria-label="Desarrollo Seguro, inicio">
          <img src="/app/assets/desarrollo-seguro-logo-v1.svg" alt="DesarrolloSeguro.org" />
        </a>
      </header>
      <div id="public-audit-page-content" className="ds-audit-report-page__content">
        {state.kind === "loading" ? (
          <div role="status">
            <h1 id="public-audit-page-heading">Cargando el informe público</h1>
            <p>Estamos validando el informe antes de mostrarlo.</p>
          </div>
        ) : (
          <section role="alert" aria-labelledby="public-audit-page-heading">
            <h1 id="public-audit-page-heading">{state.message}</h1>
            <p>No se muestran datos internos de la consulta.</p>
            <a href="/desarrollo-seguro/">Volver a Desarrollo Seguro</a>
          </section>
        )}
      </div>
    </main>
  );
}

function AuditHistory({ entries }: { entries: PublicAuditHistoryEntry[] }) {
  return (
    <section className="ds-audit-history" aria-labelledby="public-audit-history-heading">
      <h2 id="public-audit-history-heading">Otros informes de este dominio</h2>
      <ol>
        {entries.map((entry) => (
          <li key={entry.reportId}>
            <a href={`/app/?audit-report=${encodeURIComponent(entry.reportId)}&audit-host=${encodeURIComponent(entry.hostname)}`}>
              Informe del {entry.completedAt}
            </a>
            <span>{getStatusLabel(entry.status)}</span>
            {entry.score === null ? <span>Sin nota publicada en el resumen</span> : <span>{entry.score} de 100</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function getExpectedHostnameContext(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const hostname = new URLSearchParams(window.location.search).get("audit-host");
  return hostname || undefined;
}

function getSafeErrorMessage(error: unknown): string {
  if (error instanceof PublicAuditApiError && error.code === "public_audit_http_error") {
    if (error.status === 404) return "No se encontró el informe solicitado";
    return "No se pudo consultar el informe público";
  }
  return "El informe no es compatible o no se pudo validar";
}

function getStatusLabel(status: PublicAuditHistoryEntry["status"]): string {
  return { complete: "Completo", incomplete: "Incompleto", failed: "Fallido" }[status];
}
