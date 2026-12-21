import { SCORE_BASIS_SUMMARY } from "../../copy/legal-findings-copy.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import type { ScoreBasisModel } from "./score-basis-presenter.js";

/** «Cómo se formó la nota»: rúbrica en lenguaje técnico, plegable cerrado (D-UI-8). */
export function ScoreBasisDetails({ model }: { model: ScoreBasisModel }) {
  return (
    <TechnicalDetails summary={SCORE_BASIS_SUMMARY}>
      {model.groups === null
        ? <p>La rúbrica no pudo producir una cifra con la cobertura esencial disponible.</p>
        : (
          <ul className="ds-fact-list">
            {model.groups.map((group) => (
              <li key={group.key}>
                <b>Grupo de hechos · {group.severityLabel}</b>
                <span> Penalización por consecuencia: {group.consequencePenalty} puntos.</span>
                <span> {group.distributionLabel}: {group.distributionPenalty} puntos.</span>
              </li>
            ))}
          </ul>
        )}
      <p>{model.note}</p>
    </TechnicalDetails>
  );
}
