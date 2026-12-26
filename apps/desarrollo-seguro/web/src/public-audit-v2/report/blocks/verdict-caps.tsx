import { VERDICT_COPY } from "../../copy/verdict-copy.js";
import { SCORE_V3_COPY } from "../../copy/score-v3-copy.js";
import { ReportLinkButton } from "../../ui/report-link-button.js";
import { focusReportTargetWhenPresent, prefersReducedMotion } from "../focus-report-target.js";
import type { VerdictModel } from "./verdict-presenter.js";

/**
 * «Límites aplicados por hechos acreditados»: literal D3 del dictamen 16 con el tope vigente (39 o 50) y, en informes
 * V2 sin `scoreV3`, la lista de límites por severidad. El control D3 lleva al hallazgo que determina el tope y solo se
 * pinta si el presentador confirmó que esa tarjeta (legal o técnica) existe en el informe.
 */
export function VerdictCaps({ model }: { model: VerdictModel }) {
  const { caps, capValue, capSentence, capFindingTarget } = model;
  if (capValue === null && caps.length === 0) return null;
  return (
    <div className="ds-verdict__caps" role="group" aria-label={VERDICT_COPY.capsGroupLabel}>
      <h3>{VERDICT_COPY.capsHeading}</h3>
      {capSentence !== null && <p className="ds-verdict__cap-sentence">{capSentence}</p>}
      {capFindingTarget !== null && (
        <p className="ds-verdict__cap-link">
          <ReportLinkButton onClick={() => focusReportTargetWhenPresent(capFindingTarget.cardId, { doc: document, reducedMotion: prefersReducedMotion(window) })}>
            {SCORE_V3_COPY.capFindingLink}
          </ReportLinkButton>
        </p>
      )}
      {capValue === 39 && <p className="ds-verdict__cap-sentence">{SCORE_V3_COPY.capCriterion39}</p>}
      {caps.length > 0 && (
        <ul>
          {caps.map((cap) => (
            <li key={cap.key}>
              <strong>{cap.label}</strong>
              {cap.groupTitles.length > 0
                ? <span> Grupo causal: {cap.groupTitles.join("; ")}.</span>
                : <span> Grupo causal acreditado en la rúbrica.</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
