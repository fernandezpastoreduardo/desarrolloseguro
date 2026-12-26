import { VISITOR_ADVICE_COPY } from "../../copy/visitor-advice-copy.js";
import type { VisitorAdviceModel } from "./visitor-advice-presenter.js";
import "./visitor-advice.scss";

export function VisitorAdviceBlock({ model }: { model: VisitorAdviceModel }) {
  const { complaint } = VISITOR_ADVICE_COPY;
  return (
    <section className="ds-visitor-advice" aria-labelledby="ds-visitor-advice-title">
      <h2 id="ds-visitor-advice-title">{VISITOR_ADVICE_COPY.heading}</h2>
      {model.advice === "complaint"
        ? <p>{complaint.before}<a href={complaint.href} rel="noreferrer noopener">{complaint.linkText}</a>{complaint.after}</p>
        : <p>{VISITOR_ADVICE_COPY.configureNotTried}</p>}
    </section>
  );
}
