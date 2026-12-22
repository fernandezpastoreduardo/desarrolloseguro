import { VERDICT_COPY } from "../../copy/verdict-copy.js";
import { scoreCapSentence } from "../../copy/score-v3-copy.js";
import type { VerdictModel } from "./verdict-presenter.js";

/**
 * «Límites aplicados por hechos acreditados»: literal D3 del dictamen 16 con el tope vigente (39 o 50) y, en informes
 * V2 sin `scoreV3`, la lista de límites por severidad. El enlace al hallazgo no se pinta hasta que el DTO traiga
 * `appliedCapFindingRef` (T6-0).
 */
export function VerdictCaps({ model }: { model: VerdictModel }) {
  const { caps, capValue } = model;
  if (capValue === null && caps.length === 0) return null;
  return (
    <div className="ds-verdict__caps" role="group" aria-label={VERDICT_COPY.capsGroupLabel}>
      <h3>{VERDICT_COPY.capsHeading}</h3>
      {capValue !== null && <p className="ds-verdict__cap-sentence">{scoreCapSentence(capValue)}</p>}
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
