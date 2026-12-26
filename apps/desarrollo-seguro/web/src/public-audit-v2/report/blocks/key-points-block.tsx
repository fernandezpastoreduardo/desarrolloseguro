import { KEY_POINTS_COPY } from "../../copy/key-points-copy.js";
import { Pictogram } from "../../ui/pictogram.js";
import type { KeyPointsModel } from "./key-points-presenter.js";
import "./key-points.scss";

/** «Lo que debes saber» tras los hallazgos jurídicos: una tarjeta corta por hecho. */
export function KeyPointsBlock({ model }: { model: KeyPointsModel }) {
  return (
    <section className="ds-key-points" aria-labelledby="ds-key-points-title">
      <h3 id="ds-key-points-title" className="ds-key-points__title">{KEY_POINTS_COPY.heading}</h3>
      {model.nothing !== null && <p className="ds-key-points__nothing">{model.nothing}</p>}
      {model.points.length > 0 && (
        <ul className="ds-key-points__list">
          {model.points.map((point) => (
            <li key={point.id} className="ds-key-points__item">
              <Pictogram name={point.pictogram} />
              <div>
                {point.tag !== null && <p className="ds-key-points__tag">{point.tag}</p>}
                {point.title !== null && <h4>{point.title}</h4>}
                {point.sentences.length > 0 && <p>{point.sentences.join(" ")}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {model.omitted > 0 && <p className="ds-key-points__more">{KEY_POINTS_COPY.moreSentence(model.omitted)}</p>}
    </section>
  );
}
