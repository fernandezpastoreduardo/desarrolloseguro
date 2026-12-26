import { TRANSPARENCY_BLOCK_ID, TRANSPARENCY_COPY as COPY } from "../../copy/transparency-copy.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { TransparencyIcon } from "./transparency-icons.js";
import type { TransparencyCategory, TransparencyModel } from "./transparency-presenter.js";
import "./transparency.scss";

function CategoryGrid({ title, categories }: { title: string; categories: TransparencyCategory[] }) {
  if (categories.length === 0) return null;
  return (
    <div className="ds-transparency__group">
      <h3 className="ds-transparency__group-title">{title}</h3>
      <ul className="ds-transparency__grid">
        {categories.map((category) => (
          <li key={category.key} className="ds-transparency__category" data-category={category.key}>
            <details>
              <summary><TransparencyIcon name={category.icon} /><span>{category.label}</span></summary>
              {category.official === null ? null : <p>{COPY.officialName}: <span lang="en">{category.official}</span></p>}
              <p>{category.declared}</p>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Bloque «Transparencia» (spec TR1): peso cero, nota propia, señales y lo que declara el aviso. */
export function TransparencyBlock({ model }: { model: TransparencyModel }) {
  return (
    <ReportBlock id={TRANSPARENCY_BLOCK_ID} title={COPY.title} meaning={COPY.meaning} state={model.state === "not-applicable" ? undefined : model.state}
      pictogram={<Pictogram name="checks" />}>
      <div className="ds-transparency">
        <div className="ds-transparency__score">
          <p className="ds-transparency__value">{model.score}{model.provisional ? <span> · {COPY.provisional}</span> : null}</p>
          <p className="ds-transparency__weight">{COPY.zeroWeight}</p>
          {model.coverage === null ? null : <p>{model.coverage}</p>}
          {model.provisional ? <p>{COPY.provisionalNote}</p> : null}
        </div>
        <CategoryGrid title={COPY.collect} categories={model.data} />
        <CategoryGrid title={COPY.actions} categories={model.actions} />
        {model.partnerStatement === null ? null : <p className="ds-transparency__partners">{model.partnerStatement}</p>}
        {model.partnerLines.map((line) => <p key={line} className="ds-transparency__partners">{line}</p>)}
        {model.notes.map((note) => <p key={note} className="ds-transparency__note">{note}</p>)}
        {model.source === null ? null : <>
          {model.disclaimer === null ? null : <p className="ds-transparency__note">{model.disclaimer}</p>}
          <p className="ds-transparency__note">{model.source}</p>
        </>}
        {model.signals.length === 0 ? null : (
          <ul className="ds-transparency__signals">
            {model.signals.map((signal) => (
              <li key={signal.code} data-signal={signal.code}>
                <h3>{signal.title}</h3>
                <p>{signal.text}</p>
                <p>{signal.points}</p>
              </li>
            ))}
          </ul>
        )}
        {model.capNote === null ? null : <p className="ds-transparency__note">{model.capNote}</p>}
        {model.measured.length === 0 || model.state === "not-applicable" ? null : <>
          <p className="ds-transparency__note">{COPY.measuredTitle}</p>
          <ul className="ds-transparency__unmeasured">{model.measured.map((name) => <li key={name}>{name}</li>)}</ul>
        </>}
        {model.unmeasured.length === 0 || model.state === "not-applicable" ? null : <>
          <p className="ds-transparency__note">{COPY.unmeasuredTitle}</p>
          <ul className="ds-transparency__unmeasured">
            {model.unmeasured.map((name) => <li key={name} data-unmeasured>{name}</li>)}
          </ul>
        </>}
      </div>
    </ReportBlock>
  );
}
