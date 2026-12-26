import { REPORT_VIEWS_COPY } from "../../copy/report-views-copy.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportViewLink } from "./report-view-link.js";
import { REPORT_VIEW_INFO, type ReportTopicView } from "./report-views.js";
import "./report-views.scss";

/** «Ver con detalle»: solo las vistas que tienen datos en este informe. */
export function ReportViewList({ views }: { views: readonly ReportTopicView[] }) {
  return (
    <nav className="ds-report-views" aria-labelledby="ds-report-views-title">
      <h2 id="ds-report-views-title">{REPORT_VIEWS_COPY.listTitle}</h2>
      <ul>
        {views.map((view) => (
          <li key={view}>
            <ReportViewLink view={view} className="ds-report-views__link">
              <Pictogram name={REPORT_VIEW_INFO[view].pictogram} />
              <span>{REPORT_VIEW_INFO[view].title}</span>
              <span aria-hidden="true">›</span>
            </ReportViewLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
