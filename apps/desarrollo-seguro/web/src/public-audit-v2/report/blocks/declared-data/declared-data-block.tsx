import { useId } from "react";
import { DECLARED_DATA_COPY as COPY } from "../../../copy/declared-data-copy.js";
import { Pictogram } from "../../../ui/pictogram.js";
import type { DeclaredDataModel } from "./declared-data-presenter.js";
import "./declared-data.scss";

/** Destacado propio tras los hallazgos jurídicos: lista corta a la vista y el resto en «Ver todo». */
export function DeclaredDataBlock({ model }: { model: DeclaredDataModel }) {
  const headingId = useId();
  return (
    <section className="ds-declared-data" aria-labelledby={headingId}>
      <div className="ds-declared-data__head">
        <Pictogram name="lens" />
        <div>
          <p className="ds-declared-data__area">{COPY.area}</p>
          <h3 id={headingId}>{COPY.heading}</h3>
        </div>
      </div>
      <Names names={model.short} />
      {model.rest.length === 0 ? null : (
        <details>
          <summary>{COPY.seeAll(model.total)}</summary>
          <Names names={model.rest} />
        </details>
      )}
      {model.incomplete === null ? null : <p className="ds-declared-data__note">{model.incomplete}</p>}
    </section>
  );
}

function Names({ names }: { names: readonly string[] }) {
  return <ul>{names.map((name) => <li key={name}>{name}</li>)}</ul>;
}
