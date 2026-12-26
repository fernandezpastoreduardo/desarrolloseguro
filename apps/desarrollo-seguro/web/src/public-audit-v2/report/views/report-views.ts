import { REPORT_VIEWS_COPY } from "../../copy/report-views-copy.js";
import type { PictogramName } from "../../ui/pictogram-shapes.js";

/** Vistas de tema implementadas (RD-5 en adelante). Un bloque sin vista propia se queda en el resumen. */
export const REPORT_TOPIC_VIEWS = ["cookies", "conexiones"] as const;
export type ReportTopicView = (typeof REPORT_TOPIC_VIEWS)[number];
export type ReportViewId = ReportTopicView | "summary";

export const REPORT_VIEW_INFO: Readonly<Record<ReportTopicView, { readonly title: string; readonly pictogram: PictogramName }>> = {
  cookies: { title: REPORT_VIEWS_COPY.titles.cookies, pictogram: "cookie" },
  conexiones: { title: REPORT_VIEWS_COPY.titles.conexiones, pictogram: "globe" },
};

export const REPORT_VIEW_PARAM = "audit-view";

/** Un slug desconocido muestra el resumen. */
export function readReportView(search: string): ReportViewId {
  const value = new URLSearchParams(search).get(REPORT_VIEW_PARAM);
  return REPORT_TOPIC_VIEWS.find((view) => view === value) ?? "summary";
}

/** La misma dirección del informe con la vista pedida; el resumen no lleva parámetro. */
export function reportViewSearch(search: string, view: ReportViewId): string {
  const params = new URLSearchParams(search);
  if (view === "summary") params.delete(REPORT_VIEW_PARAM);
  else params.set(REPORT_VIEW_PARAM, view);
  return `?${params.toString()}`;
}
