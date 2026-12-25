import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { HOSTNAME_PERCENT_ENCODING_MESSAGE, HOSTNAME_RESERVED_SUFFIX_MESSAGE, normalizePublicAuditHostname } from "@desarrolloseguro/core/public-audit-hostname";
import {
  PublicAuditV2ReadApiError,
  publicAuditV2ReadApi,
  type PublicAuditV2HistoryEntry,
  type PublicAuditV2LoadedReport,
  type PublicAuditV2ReadApi as PublicAuditV2ReadClient,
} from "./public-audit-v2-api.js";
import type { PublicAuditReportSummaryV1 } from "@desarrolloseguro/core/public-audit-report-summary-v1";
import { loadPublicAuditReportChunk, type PublicAuditReportChunk } from "./report/load-report-chunk.js";
import { PublicAuditV2Frame } from "./public-audit-v2-frame.js";
import {
  buildHistoryHref,
  buildReportHref,
  isPublicAuditV2Uuid,
  parsePublicAuditV2JobTarget,
  readPublicAuditV2Route,
  type PublicAuditV2Route,
} from "./public-audit-v2-routes.js";
import { PublicAuditV2HistoryView, type HistoryViewState } from "./public-audit-v2-history-view.js";
import { PublicAuditV2RequestView } from "./public-audit-v2-request-view.js";
import type { PublicAuditV2RequestApi } from "./public-audit-v2-admission-submit.js";
import { PublicAuditV2ProgressPage } from "./progress/progress-page.js";
import type { PublicAuditV2JobLoader } from "./use-public-audit-v2-job.js";
import "./public-audit-v2-page.scss";

type PageState =
  | { kind: "idle" }
  | { kind: "progress" }
  | { kind: "history-loading"; hostname: string }
  | { kind: "history-ready"; hostname: string; entries: PublicAuditV2HistoryEntry[] }
  | { kind: "history-error"; message: string }
  | { kind: "report-loading" }
  | { kind: "report-ready"; report: PublicAuditV2LoadedReport; ReportView: PublicAuditReportChunk["PublicAuditReportView"] }
  | { kind: "report-error"; message: string; transient: boolean }
  | { kind: "summary-ready"; summary: PublicAuditReportSummaryV1; SummaryView: PublicAuditSummaryChunk["PublicAuditV2SummaryView"] };

export const REUSED_REPORT_NOTICE = "Este resultado corresponde a un informe ya existente. No se inicia un análisis nuevo con esta consulta.";

// Vista y textos del resumen: solo se descargan cuando un enlace ya no tiene informe completo.
type PublicAuditSummaryChunk = typeof import("./public-audit-v2-summary-view.js");

export type PublicAuditV2ReadApi = Pick<PublicAuditV2ReadClient, "loadHistory" | "loadReport" | "loadReportSummary">;

export type PublicAuditV2AdmissionClient = PublicAuditV2RequestApi & PublicAuditV2JobLoader;

export function PublicAuditV2Page({ api = publicAuditV2ReadApi, admissionApi }: { api?: PublicAuditV2ReadApi; admissionApi?: PublicAuditV2AdmissionClient }) {
  const [route, setRoute] = useState(readRoute);
  const [hostname, setHostname] = useState(route.hostname ?? "");
  const [state, setState] = useState<PageState>(() => initialState(route));

  const [automatic, setAutomatic] = useState(false);
  const reportContainer = useRef<HTMLDivElement>(null);
  const reusedRef = useRef(route.reused);
  const openReport = useCallback((reportId: string, domain: string) => {
    window.history.replaceState({}, "", buildReportHref(reportId, domain, reusedRef.current));
    setAutomatic(true);
    setState({ kind: "report-loading" });
    setRoute({ reportId, hostname: domain, jobId: null, view: null, reused: reusedRef.current });
  }, []);
  useLayoutEffect(() => {
    if (automatic && (state.kind === "report-ready" || state.kind === "summary-ready")) reportContainer.current?.querySelector("h1")?.focus();
  }, [automatic, state]);

  useEffect(() => {
    let active = true;
    if (route.reportId === null && route.jobId !== null) return undefined;
    if (route.reportId !== null) {
      if (!isPublicAuditV2Uuid(route.reportId)) {
        setState({ kind: "report-error", message: "El identificador del informe no es válido.", transient: false });
        return;
      }
      setState({ kind: "report-loading" });
      // La vista del informe vive en su propio paquete: se pide a la vez que los datos.
      void Promise.all([api.loadReport(route.reportId, route.hostname ?? undefined), loadPublicAuditReportChunk()])
        .then(([report, { PublicAuditReportView }]) => {
          if (active) setState({ kind: "report-ready", report, ReportView: PublicAuditReportView });
        })
        .catch(async (error: unknown) => {
          if (!isNotFound(error)) throw error;
          // Sin informe completo (más de 90 días) puede quedar su resumen; un 404 del resumen es «no encontrado».
          const [summary, { PublicAuditV2SummaryView }] = await Promise.all([
            api.loadReportSummary(route.reportId!, route.hostname ?? undefined),
            import("./public-audit-v2-summary-view.js"),
          ]);
          if (active) setState({ kind: "summary-ready", summary, SummaryView: PublicAuditV2SummaryView });
        })
        .catch((error: unknown) => {
          if (active) setState({ kind: "report-error", message: getSafeErrorMessage(error, true), transient: isTransientReadError(error) });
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

  async function submitHistory(): Promise<void> {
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
    const { rectifications, ...publishedReport } = state.report;
    return (
      <PublicAuditV2Frame announcement={announcementMessage}>
        <div className="ds-audit-v2-report-page" ref={reportContainer}>
          <nav className="ds-audit-v2-report-page__navigation" aria-label="Navegación del informe V2">
            <a href={buildHistoryHref(state.report.hostname)}>Volver al historial de {state.report.hostname}</a>
          </nav>
          {route.reused ? <p className="ds-audit-v2-report-page__reused" role="note">{REUSED_REPORT_NOTICE}</p> : null}
          <state.ReportView report={publishedReport} rectifications={rectifications} />
        </div>
      </PublicAuditV2Frame>
    );
  }

  if (state.kind === "summary-ready") {
    return (
      <PublicAuditV2Frame announcement={announcementMessage}>
        <div className="ds-audit-v2-report-page" ref={reportContainer}>
          <nav className="ds-audit-v2-report-page__navigation" aria-label="Navegación del informe V2">
            <a href={buildHistoryHref(state.summary.hostname)}>Volver al historial de {state.summary.hostname}</a>
          </nav>
          <state.SummaryView summary={state.summary} />
        </div>
      </PublicAuditV2Frame>
    );
  }

  if (state.kind === "report-loading" || state.kind === "report-error") {
    return (
      <PublicAuditV2Frame announcement={announcementMessage}>
        <main className={state.kind === "report-loading" ? "ds-audit-v2 ds-audit-v2--loading" : "ds-audit-v2"} aria-labelledby="ds-audit-v2-heading">
          <div className="ds-audit-v2__content">
            {state.kind === "report-loading" ? (
              <section role="status" aria-live="polite">
                <h1 id="ds-audit-v2-heading">Cargando el informe público V2</h1>
                <p>Estamos validando el informe antes de mostrarlo.</p>
              </section>
            ) : (
              <section role="alert" aria-labelledby="ds-audit-v2-heading">
                <h1 id="ds-audit-v2-heading">{state.message}</h1>
                <p>{state.transient
                  ? "El informe puede existir: el servicio o tu conexión han fallado un momento. Vuelve a intentarlo; si sigue igual, prueba más tarde con este mismo enlace."
                  : "No se muestran datos internos ni contenido sin validar."}</p>
                {state.transient && <p><button type="button" className="ds-audit-v2__retry" onClick={() => window.location.reload()}>Volver a intentarlo</button></p>}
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
      <PublicAuditV2HistoryView
        state={toHistoryViewState(state)}
        hostname={hostname}
        onHostnameChange={setHostname}
        onSubmit={() => void submitHistory()}
      />
    </PublicAuditV2Frame>
  );
}

function toHistoryViewState(state: PageState): HistoryViewState {
  if (state.kind === "history-loading") return { kind: "loading", hostname: state.hostname };
  if (state.kind === "history-ready") return { kind: "ready", hostname: state.hostname, entries: state.entries };
  if (state.kind === "history-error") return { kind: "error", message: state.message };
  return { kind: "idle" };
}

function readRoute(): PublicAuditV2Route {
  if (typeof window === "undefined") return { reportId: null, jobId: null, hostname: null, view: null, reused: false };
  return readPublicAuditV2Route(window.location.search);
}

function initialState(route: PublicAuditV2Route): PageState {
  if (route.reportId !== null) return { kind: "report-loading" };
  if (route.jobId !== null) return { kind: "progress" };
  if (route.hostname !== null) return { kind: "history-loading", hostname: route.hostname };
  return { kind: "idle" };
}

/** Error pasajero (sin respuesta o 5xx), no un informe inexistente o inválido: se puede reintentar. */
function isTransientReadError(error: unknown): boolean {
  return error instanceof PublicAuditV2ReadApiError && error.code === "http_error" && (error.status === undefined || error.status >= 500);
}

function isNotFound(error: unknown): boolean {
  return error instanceof PublicAuditV2ReadApiError && error.code === "http_error" && error.status === 404;
}

function getSafeErrorMessage(error: unknown, report: boolean): string {
  if (report && isTransientReadError(error)) return "No se pudo cargar el informe ahora.";
  if (error instanceof PublicAuditV2ReadApiError && error.code === "hostname_percent_encoding") {
    return HOSTNAME_PERCENT_ENCODING_MESSAGE;
  }
  if (error instanceof PublicAuditV2ReadApiError && error.code === "hostname_reserved_suffix") {
    return HOSTNAME_RESERVED_SUFFIX_MESSAGE;
  }
  if (error instanceof PublicAuditV2ReadApiError && error.code === "invalid_input") {
    return report ? "El identificador o el dominio del informe no es válido." : "Escribe un dominio público válido.";
  }
  if (isNotFound(error) && report) {
    return "No se encontró el informe solicitado. Comprueba el enlace o consulta el historial del dominio.";
  }
  return report
    ? "El informe no es compatible o no se pudo validar."
    : "No se pudo consultar el historial público.";
}
