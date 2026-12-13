import { useEffect, useState, type FormEvent } from "react";
import { normalizePublicAuditHostname } from "@desarrolloseguro/core/public-audit-hostname";
import { PublicAuditReportView } from "../public-scan-portal/public-audit-report.js";
import {
  PublicAuditV2ReadApiError,
  publicAuditV2ReadApi,
  type PublicAuditV2HistoryEntry,
  type PublicAuditV2ReadApi as PublicAuditV2ReadClient,
} from "./public-audit-v2-api.js";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import "./public-audit-v2-page.scss";

const REPORT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const HISTORY_LIMIT = 12;
const V2_ROUTE = "/app/v2/";

type PageState =
  | { kind: "idle" }
  | { kind: "history-loading"; hostname: string }
  | { kind: "history-ready"; hostname: string; entries: PublicAuditV2HistoryEntry[] }
  | { kind: "history-error"; message: string }
  | { kind: "report-loading" }
  | { kind: "report-ready"; report: PublicAuditPublishedReportV2 }
  | { kind: "report-error"; message: string };

export type PublicAuditV2ReadApi = Pick<PublicAuditV2ReadClient, "loadHistory" | "loadReport">;

export function PublicAuditV2Page({ api = publicAuditV2ReadApi }: { api?: PublicAuditV2ReadApi }) {
  const [route] = useState(readRoute);
  const [hostname, setHostname] = useState(route.hostname ?? "");
  const [state, setState] = useState<PageState>(() => initialState(route));

  useEffect(() => {
    let active = true;
    if (route.reportId !== null) {
      if (!REPORT_ID.test(route.reportId)) {
        setState({ kind: "report-error", message: "El identificador del informe no es válido." });
        return;
      }
      setState({ kind: "report-loading" });
      void api.loadReport(route.reportId, route.hostname ?? undefined)
        .then((report) => {
          if (active) setState({ kind: "report-ready", report });
        })
        .catch((error: unknown) => {
          if (active) setState({ kind: "report-error", message: getSafeErrorMessage(error, true) });
        });
      return () => { active = false; };
    }

    if (route.hostname !== null) {
      setState({ kind: "history-loading", hostname: route.hostname });
      void api.loadHistory(route.hostname)
        .then((entries) => {
          if (active) setState({ kind: "history-ready", hostname: route.hostname!, entries });
        })
        .catch((error: unknown) => {
          if (active) setState({ kind: "history-error", message: getSafeErrorMessage(error, false) });
        });
    }
    return () => { active = false; };
  }, [api, route]);

  async function submitHistory(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    let canonicalHostname: string;
    try {
      canonicalHostname = normalizePublicAuditHostname(hostname.trim());
    } catch {
      setState({ kind: "history-error", message: "Escribe un dominio público válido." });
      return;
    }
    setHostname(canonicalHostname);
    setState({ kind: "history-loading", hostname: canonicalHostname });
    try {
      const entries = await api.loadHistory(canonicalHostname);
      window.history.replaceState({}, "", buildHistoryHref(canonicalHostname));
      setState({ kind: "history-ready", hostname: canonicalHostname, entries });
    } catch (error) {
      setState({ kind: "history-error", message: getSafeErrorMessage(error, false) });
    }
  }

  if (state.kind === "report-ready") {
    return (
      <div className="ds-audit-v2-report-page">
        <nav className="ds-audit-v2-report-page__navigation" aria-label="Navegación del informe V2">
          <a href={buildHistoryHref(state.report.hostname)}>Volver al historial de {state.report.hostname}</a>
        </nav>
        <PublicAuditReportView report={state.report} />
      </div>
    );
  }

  if (state.kind === "report-loading" || state.kind === "report-error") {
    return (
      <main className="ds-audit-v2" aria-labelledby="ds-audit-v2-heading">
        <PageHeader />
        <div className="ds-audit-v2__content">
          {state.kind === "report-loading" ? (
            <section role="status" aria-live="polite">
              <h1 id="ds-audit-v2-heading">Cargando el informe público V2</h1>
              <p>Estamos validando el informe antes de mostrarlo.</p>
            </section>
          ) : (
            <section role="alert" aria-labelledby="ds-audit-v2-heading">
              <h1 id="ds-audit-v2-heading">{state.message}</h1>
              <p>No se muestran datos internos ni contenido sin validar.</p>
              <a href={buildHistoryHref(route.hostname ?? "")}>Volver al historial</a>
            </section>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="ds-audit-v2" aria-labelledby="ds-audit-v2-heading">
      <a className="ds-audit-v2__skip" href="#ds-audit-v2-content">Saltar al contenido</a>
      <PageHeader />
      <div className="ds-audit-v2__content" id="ds-audit-v2-content">
        <header className="ds-audit-v2__intro">
          <p className="ds-audit-v2__eyebrow">Consulta pública · V2</p>
          <h1 id="ds-audit-v2-heading">Informes de auditoría pública</h1>
          <p>Consulta informes publicados y el alcance que tuvo cada observación. La evaluación ética no es una certificación.</p>
        </header>

        <form className="ds-audit-v2__search" onSubmit={(event) => void submitHistory(event)}>
          <label htmlFor="ds-audit-v2-hostname">Dominio</label>
          <div className="ds-audit-v2__search-row">
            <input
              autoComplete="url"
              id="ds-audit-v2-hostname"
              name="hostname"
              onChange={(event) => setHostname(event.currentTarget.value)}
              placeholder="example.org"
              required
              type="text"
              value={hostname}
            />
            <button type="submit" disabled={state.kind === "history-loading"}>
              {state.kind === "history-loading" ? "Consultando…" : "Consultar historial"}
            </button>
          </div>
        </form>

        {state.kind === "idle" && (
          <p className="ds-audit-v2__notice">Esta vista solo consulta informes publicados; aquí no se solicita análisis.</p>
        )}
        {state.kind === "history-loading" && (
          <p className="ds-audit-v2__feedback" role="status" aria-live="polite">
            Consultando el historial de {state.hostname}…
          </p>
        )}
        {state.kind === "history-error" && (
          <p className="ds-audit-v2__feedback ds-audit-v2__feedback--error" role="alert">{state.message}</p>
        )}
        {state.kind === "history-ready" && (
          <HistoryResults hostname={state.hostname} entries={state.entries} />
        )}
      </div>
    </main>
  );
}

function PageHeader() {
  return (
    <div className="ds-audit-v2__header-wrap">
      <header className="ds-audit-v2__header">
        <a href="/desarrollo-seguro/" aria-label="Desarrollo Seguro, inicio">
          <img src="/app/assets/desarrollo-seguro-logo-v1.svg" alt="DesarrolloSeguro.org" />
        </a>
        <a className="ds-audit-v2__legacy-link" href="/app/">Portal actual</a>
      </header>
    </div>
  );
}

function HistoryResults({ hostname, entries }: { hostname: string; entries: PublicAuditV2HistoryEntry[] }) {
  return (
    <section className="ds-audit-v2__results" aria-labelledby="ds-audit-v2-history-heading">
      <h2 id="ds-audit-v2-history-heading">Historial de {hostname}</h2>
      {entries.length === 0 ? (
        <div className="ds-audit-v2__empty">
          <p>Aún no hay informes V2 disponibles para {hostname}.</p>
          <p>Esta vista solo consulta informes publicados; aquí no se solicita análisis.</p>
        </div>
      ) : (
        <ol className="ds-audit-v2__history">
          {entries.slice(0, HISTORY_LIMIT).map((entry) => (
            <li key={entry.reportId}>
              <a href={buildReportHref(entry.reportId, entry.hostname)}>
                <strong>Informe del {formatDate(entry.completedAt)}</strong>
                <span>{getStatusLabel(entry.status)}</span>
                <span>{entry.score === null ? "Sin nota evaluable" : `${entry.score} de 100`}</span>
              </a>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function readRoute(): { reportId: string | null; hostname: string | null } {
  if (typeof window === "undefined") return { reportId: null, hostname: null };
  const params = new URLSearchParams(window.location.search);
  const reportId = params.get("audit-report");
  const hostname = params.get("audit-host");
  return { reportId, hostname };
}

function initialState(route: { reportId: string | null; hostname: string | null }): PageState {
  if (route.reportId !== null) return { kind: "report-loading" };
  if (route.hostname !== null) return { kind: "history-loading", hostname: route.hostname };
  return { kind: "idle" };
}

function getSafeErrorMessage(error: unknown, report: boolean): string {
  if (error instanceof PublicAuditV2ReadApiError && error.code === "invalid_input") {
    return report ? "El identificador o el dominio del informe no es válido." : "Escribe un dominio público válido.";
  }
  if (error instanceof PublicAuditV2ReadApiError && error.code === "http_error" && error.status === 404 && report) {
    return "No se encontró el informe solicitado.";
  }
  return report
    ? "El informe no es compatible o no se pudo validar."
    : "No se pudo consultar el historial público.";
}

function buildReportHref(reportId: string, hostname: string): string {
  const params = new URLSearchParams({ "audit-report": reportId, "audit-host": hostname });
  return `${V2_ROUTE}?${params.toString()}`;
}

function buildHistoryHref(hostname: string): string {
  return hostname.length > 0
    ? `${V2_ROUTE}?${new URLSearchParams({ "audit-host": hostname }).toString()}`
    : V2_ROUTE;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value)).replace(/\.$/u, "");
}

function getStatusLabel(status: PublicAuditV2HistoryEntry["status"]): string {
  return { complete: "Completo", incomplete: "Incompleto", failed: "Fallido" }[status];
}
