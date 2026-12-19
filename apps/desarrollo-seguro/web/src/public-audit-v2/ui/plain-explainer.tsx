import { REPORT_EXPLAINER_HEADING, type ReportExplainerKind } from "../copy/report-explainer-copy.js";
import "./plain-explainer.scss";

type PlainExplainerProps = {
  kind?: ReportExplainerKind;
  /** Texto llano que procede de `copy/`; la primitiva no redacta contenido. */
  text: string;
};

/** Caja «Qué significa» / «Por qué importa». */
export function PlainExplainer({ kind = "meaning", text }: PlainExplainerProps) {
  return (
    <p className="ds-report-explainer" data-kind={kind}>
      <b className="ds-report-explainer__heading">{REPORT_EXPLAINER_HEADING[kind]}</b> {text}
    </p>
  );
}
