import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { BEFORE_CHOICE_UNCHECKED_TEXT, NO_NOTICE_INCONCLUSIVE_LABEL } from "../../copy/no-notice-copy.js";
import { SCORE_V3_COPY } from "../../copy/score-v3-copy.js";

/** El hallazgo de cookies antes de elegir de un informe antiguo (dictamen 43 §2). Siempre visible. */
export function InconclusiveBeforeChoiceBlock() {
  return (
    <ReportBlock
      id="legal-inconclusive"
      eyebrow={SCORE_V3_COPY.previousMethodologyLabel}
      title={NO_NOTICE_INCONCLUSIVE_LABEL}
      pictogram={<Pictogram name="lens" />}
    >
      <p className="ds-fact__text">{BEFORE_CHOICE_UNCHECKED_TEXT}</p>
    </ReportBlock>
  );
}
