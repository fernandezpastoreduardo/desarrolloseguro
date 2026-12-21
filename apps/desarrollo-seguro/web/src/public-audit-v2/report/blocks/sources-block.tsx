import { SOURCES_COPY } from "../../copy/sources-copy.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { SourcesItem } from "./sources-item.js";
import type { SourcesModel } from "./sources-model.js";
import "./sources-block.scss";

/** Bloque «De dónde sale lo que ves» (UI-14b). */
export function SourcesBlock({ model }: { model: SourcesModel }) {
  return (
    <ReportBlock
      id="public-audit-sources"
      eyebrow={SOURCES_COPY.eyebrow}
      title={SOURCES_COPY.title}
      pictogram={<Pictogram name="report" />}
    >
      {model.sources.length === 0
        ? <p>{SOURCES_COPY.empty}</p>
        : <ol className="ds-sources__list">{model.sources.map((source) => <SourcesItem key={source.key} source={source} />)}</ol>}
      <p className="ds-sources__history">
        <a href={model.historyHref}>{SOURCES_COPY.otherReports(model.hostname)}</a>
      </p>
    </ReportBlock>
  );
}
