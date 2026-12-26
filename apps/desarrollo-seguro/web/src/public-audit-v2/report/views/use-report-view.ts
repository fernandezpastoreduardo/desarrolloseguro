import { useSyncExternalStore } from "react";
import { readReportView, reportViewSearch, type ReportViewId } from "./report-views.js";

const CHANGE_EVENT = "ds:report-view";

function subscribe(notify: () => void): () => void {
  window.addEventListener("popstate", notify);
  window.addEventListener(CHANGE_EVENT, notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener(CHANGE_EVENT, notify);
  };
}

/** La vista sale de la URL: recargar la reconstruye y «Atrás» vuelve a la anterior. No se guarda nada en el navegador. */
export function useReportView(): ReportViewId {
  return readReportView(useSyncExternalStore(subscribe, () => window.location.search, () => ""));
}

export function reportViewHref(view: ReportViewId): string {
  return `${window.location.pathname}${reportViewSearch(window.location.search, view)}`;
}

/** Cambia de vista sin recargar ni volver a pedir el informe. */
export function openReportView(view: ReportViewId): void {
  window.history.pushState({}, "", reportViewHref(view));
  window.scrollTo(0, 0);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
