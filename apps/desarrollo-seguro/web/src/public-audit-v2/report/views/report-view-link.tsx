import type { MouseEvent, ReactNode } from "react";
import { openReportView, reportViewHref } from "./use-report-view.js";
import type { ReportViewId } from "./report-views.js";

/** Enlace real (se puede abrir en otra pestaña) que, con un clic normal, cambia de vista sin recargar. */
export function ReportViewLink({ view, className, children }: { view: ReportViewId; className?: string; children: ReactNode }) {
  const open = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openReportView(view);
  };
  return <a href={reportViewHref(view)} className={className} onClick={open}>{children}</a>;
}
