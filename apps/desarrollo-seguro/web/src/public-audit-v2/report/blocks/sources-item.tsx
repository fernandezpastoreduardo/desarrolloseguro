import { SOURCES_COPY } from "../../copy/sources-copy.js";
import type { SourceItem } from "./sources-model.js";

/** Una fuente con su ficha y un enlace externo identificado como tal. */
export function SourcesItem({ source }: { source: SourceItem }) {
  return (
    <li className="ds-sources__item" id={source.anchorId}>
      <p className="ds-sources__kind">{source.kind}</p>
      <h3>{source.title}</h3>
      <p>{source.origin}</p>
      <dl className="ds-sources__details">
        {source.details.map(({ term, value }) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}
      </dl>
      {source.href ? (
        <p>
          <a href={source.href} rel="noopener noreferrer" aria-label={`${SOURCES_COPY.openSource}: ${source.title}, enlace externo`}>
            {SOURCES_COPY.openSource} <span aria-hidden="true">↗</span>
          </a>
          <span className="ds-sources__external"> {SOURCES_COPY.externalNotice}</span>
        </p>
      ) : (
        <p>{source.url}</p>
      )}
    </li>
  );
}
