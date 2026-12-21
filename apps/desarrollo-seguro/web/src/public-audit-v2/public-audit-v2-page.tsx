import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { normalizePublicAuditHostname } from "@desarrolloseguro/core/public-audit-hostname";
import { PublicAuditReportView } from "./report/public-audit-report.js";
import {
  PublicAuditV2ReadApiError,
  publicAuditV2ReadApi,
  type PublicAuditV2HistoryEntry,
  type PublicAuditV2ReadApi as PublicAuditV2ReadClient,
} from "./public-audit-v2-api.js";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { PublicAuditV2Frame } from "./public-audit-v2-frame.js";
import {
  buildHistoryHref,
  buildReportHref,
  isPublicAuditV2Uuid,
  parsePublicAuditV2JobTarget,
  PUBLIC_AUDIT_V2_ROUTE,
  readPublicAuditV2Route,
  type PublicAuditV2Route,
} from "./public-audit-v2-routes.js";
import { PublicAuditV2RequestView } from "./public-audit-v2-request-view.js";
import type { PublicAuditV2RequestApi } from "./public-audit-v2-admission-submit.js";
import { PublicAuditV2ProgressPage } from "./progress/progress-page.js";
import type { PublicAuditV2JobLoader } from "./use-public-audit-v2-job.js";
import "./public-audit-v2-page.scss";

const HISTORY_LIMIT = 12;

type PageState =
  | { kind: "idle" }
  | { kind: "progress" }
  | { kind: "history-loading"; hostname: string }
  | { kind: "history-ready"; hostname: string; entries: PublicAuditV2HistoryEntry[] }
  | { kind: "history-error"; message: string }
  | { kind: "report-loading" }
  | { kind: "report-ready"; report: PublicAuditPublishedReportV2 }
  | { kind: "report-error"; message: string };

export type PublicAuditV2ReadApi = Pick<PublicAuditV2ReadClient, "loadHistory" | "loadReport">;

export type PublicAuditV2AdmissionClient = PublicAuditV2RequestApi & PublicAuditV2JobLoader;

export function PublicAuditV2Page({ api = publicAuditV2ReadApi, admissionApi }: { api?: PublicAuditV2ReadApi; admissionApi?: PublicAuditV2AdmissionClient }) {
  const [route, setRoute] = useState(readRoute);
  const [hostname, setHostname] = useState(route.hostname ?? "");
  const [state, setState] = useState<PageState>(() => initialState(route));

  const [automatic, setAutomatic] = useState(false);
  const reportContainer = useRef<HTMLDivElement>(null);
  const openReport = useCallback((reportId: string, domain: string) => {
    window.history.replaceState({}, "", buildReportHref(reportId, domain));
    setAutomatic(true);
    setState({ kind: "report-loading" });
    setRoute({ reportId, hostname: domain, jobId: null, view: null });
  }, []);
  useLayoutEffect(() => {
    if (automatic && state.kind === "report-ready") reportContainer.current?.querySelector("h1")?.focus();
  }, [automatic, state]);

  useEffect(() => {
    let active = true;
    if (route.reportId === null && route.jobId !== null) return undefined;
    if (route.reportId !== null) {
      if (!isPublicAuditV2Uuid(route.reportId)) {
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

  const announcementMessage = automatic && state.kind === "report-ready"
    ? `El análisis ha terminado. Se muestra el informe de ${state.report.hostname}.`
    : "";

  if (state.kind === "progress") {
    return (
      <PublicAuditV2Frame announcement={announcementMessage}>
        <main className="ds-audit-v2 ds-progress" aria-labelledby="ds-audit-v2-heading">
          <div className="ds-progress__content">
            <PublicAuditV2ProgressPage target={parsePublicAuditV2JobTarget(route)} api={admissionApi} onComplete={openReport} />
          </div>
        </main>
      </PublicAuditV2Frame>
    );
  }

  if (state.kind === "report-ready") {
    return (
      <PublicAuditV2Frame announcement={announcementMessage}>
        <div className="ds-audit-v2-report-page" ref={reportContainer}>
          <nav className="ds-audit-v2-report-page__navigation" aria-label="Navegación del informe V2">
            <a href={buildHistoryHref(state.report.hostname)}>Volver al historial de {state.report.hostname}</a>
          </nav>
          <PublicAuditReportView report={state.report} />
        </div>
      </PublicAuditV2Frame>
    );
  }

  if (state.kind === "report-loading" || state.kind === "report-error") {
    return (
      <PublicAuditV2Frame announcement={announcementMessage}>
        <main className="ds-audit-v2" aria-labelledby="ds-audit-v2-heading">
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
      </PublicAuditV2Frame>
    );
  }

  if (state.kind === "idle" && route.view !== "history") {
    return (
      <PublicAuditV2Frame announcement={announcementMessage}>
        <PublicAuditV2RequestView api={admissionApi} />
      </PublicAuditV2Frame>
    );
  }

  return (
    <PublicAuditV2Frame announcement={announcementMessage}>
      <main className="ds-audit-v2" aria-labelledby="ds-audit-v2-heading">
        <a className="ds-audit-v2__skip" href="#ds-audit-v2-content">Saltar al contenido</a>
        <div className="ds-audit-v2__content" id="ds-audit-v2-content">
          <header className="ds-audit-v2__intro">
            <p className="ds-audit-v2__eyebrow">Consulta pública</p>
            <h1 id="ds-audit-v2-heading">Informes de auditoría pública</h1>
            <p>Consulta informes publicados y el alcance que tuvo cada observación, o solicita un análisis nuevo. La evaluación ética no es una certificación.</p>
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

          <p className="ds-audit-v2__notice">
            <a href={PUBLIC_AUDIT_V2_ROUTE}>Solicitar un análisis nuevo</a>
          </p>
          {state.kind === "idle" && (
            <p className="ds-audit-v2__notice">Consulta el historial de un dominio o solicita un análisis nuevo.</p>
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
    </PublicAuditV2Frame>
  );
}

function HistoryResults({ hostname, entries }: { hostname: string; entries: PublicAuditV2HistoryEntry[] }) {
  return (
    <section className="ds-audit-v2__results" aria-labelledby="ds-audit-v2-history-heading">
      <h2 id="ds-audit-v2-history-heading">Historial de {hostname}</h2>
      {entries.length === 0 ? (
        <div className="ds-audit-v2__empty">
          <p>Aún no hay informes V2 disponibles para {hostname}.</p>
          <p><a href={PUBLIC_AUDIT_V2_ROUTE}>Solicitar un análisis de {hostname}</a></p>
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

function readRoute(): PublicAuditV2Route {
  if (typeof window === "undefined") return { reportId: null, jobId: null, hostname: null, view: null };
  return readPublicAuditV2Route(window.location.search);
}

function initialState(route: PublicAuditV2Route): PageState {
  if (route.reportId !== null) return { kind: "report-loading" };
  if (route.jobId !== null) return { kind: "progress" };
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
