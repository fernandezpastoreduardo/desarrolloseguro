import { BLOCKING_OBSERVATION_COPY } from "../../copy/blocking-observation-copy.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import type { BlockingObservation } from "./blocking-observations.js";

/** Lista semántica de lo que faltó para calcular la nota; no depende del color y lleva el rótulo técnico plegado. */
export function VerdictBlockingObservations({ items }: { items: readonly BlockingObservation[] }) {
  if (items.length === 0) return null;
  const technical = items.filter((item) => item.technical !== null);
  return (
    <section className="ds-verdict__blocking" role="status" aria-labelledby="ds-verdict-blocking-title">
      <h3 id="ds-verdict-blocking-title">{BLOCKING_OBSERVATION_COPY.heading}</h3>
      <ul aria-label={BLOCKING_OBSERVATION_COPY.listLabel}>
        {items.map((item) => (
          <li key={item.key}>
            <strong>{item.control}.</strong> {item.plain}
          </li>
        ))}
      </ul>
      {technical.length > 0 && (
        <TechnicalDetails summary={BLOCKING_OBSERVATION_COPY.technicalSummary}>
          <ul>
            {technical.map((item) => <li key={item.key}>{item.control}: {item.technical}</li>)}
          </ul>
        </TechnicalDetails>
      )}
    </section>
  );
}
