import { KEY_POINTS_COPY } from "../../copy/key-points-copy.js";
import type { KeyPointsModel } from "./key-points-presenter.js";
import "./key-points.scss";

/** «Lo más importante» bajo la nota: hasta tres puntos, del más grave al menos, con qué pasa y qué hacer. */
export function KeyPointsBlock({ model }: { model: KeyPointsModel }) {
  return (
    <section className="ds-key-points" aria-labelledby="ds-key-points-title">
      <h3 id="ds-key-points-title" className="ds-key-points__title">{KEY_POINTS_COPY.heading}</h3>
      {model.nothing !== null && <p className="ds-key-points__nothing">{model.nothing}</p>}
      {model.points.length > 0 && (
        <>
          <p className="ds-key-points__intro">{KEY_POINTS_COPY.intro}</p>
          <ol className="ds-key-points__list">
            {model.points.map((point) => (
              <li key={point.id} className="ds-key-points__item" data-severity={point.severity}>
                <p className="ds-key-points__tag">{point.tag}</p>
                <h4>{point.title}</h4>
                <p><strong>{KEY_POINTS_COPY.happensLabel}.</strong> {point.happens}</p>
                <p><strong>{KEY_POINTS_COPY.todoLabel}.</strong> {point.todo}</p>
              </li>
            ))}
          </ol>
          {model.omitted > 0 && <p className="ds-key-points__more">{KEY_POINTS_COPY.moreSentence(model.omitted)}</p>}
        </>
      )}
      {model.notes.length > 0 && (
        <div className="ds-key-points__notes">
          <h4>{KEY_POINTS_COPY.notesHeading}</h4>
          <ul>
            {model.notes.map((note) => <li key={note.id}><strong>{note.title}.</strong> {note.text}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
