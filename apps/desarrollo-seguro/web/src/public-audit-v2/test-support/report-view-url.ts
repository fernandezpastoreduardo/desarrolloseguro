import type { ReportViewId } from "../report/views/report-views.js";

/** Deja la URL de la prueba en una vista del informe (`summary` la limpia). */
export function showReportView(view: ReportViewId): void {
  window.history.replaceState({}, "", view === "summary" ? "/app/v2/" : `/app/v2/?audit-view=${view}`);
}
