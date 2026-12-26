import { useLayoutEffect, useRef } from "react";
import { Pictogram } from "../../ui/pictogram.js";
import { REPORT_VIEWS_COPY } from "../../copy/report-views-copy.js";
import { ReportViewLink } from "./report-view-link.js";
import { REPORT_VIEW_INFO, type ReportTopicView } from "./report-views.js";
import "./report-views.scss";

/** Cabecera de una vista de tema: vuelta al resumen y su único `h1`, que recibe el foco al abrirse. */
export function ReportViewHeader({ view, hostname }: { view: ReportTopicView; hostname: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, [view]);
  return (
    <header className="ds-report-view-header">
      <ReportViewLink view="summary" className="ds-report-view-header__back">‹ {hostname}</ReportViewLink>
      <div>
        <Pictogram name={REPORT_VIEW_INFO[view].pictogram} />
        <h1 ref={heading} tabIndex={-1}>{REPORT_VIEW_INFO[view].title}</h1>
      </div>
      <p className="ds-report-view-header__intro">{REPORT_VIEWS_COPY.intros[view]}</p>
    </header>
  );
}
