import { REQUEST_STEPS, REQUEST_VIEW_COPY } from "./copy/request-view-copy.js";
import { Pictogram } from "./ui/pictogram.js";
import "./public-audit-v2-request-view.scss";

/** Las tres frases llanas sobre qué hace el análisis, con su pictograma. */
export function PublicAuditV2RequestSteps() {
  return (
    <section aria-labelledby="ds-request-steps-heading" className="ds-request__steps">
      <h2 id="ds-request-steps-heading">{REQUEST_VIEW_COPY.stepsHeading}</h2>
      <ol aria-label={REQUEST_VIEW_COPY.stepsLabel}>
        {REQUEST_STEPS.map((step) => (
          <li key={step.title}>
            <Pictogram name={step.pictogram} />
            <div>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
