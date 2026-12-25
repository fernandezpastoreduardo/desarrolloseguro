import { publicAuditClarityRequestBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-clarity-before-choice-v1";
import { BROWSER_STATE_CLARITY_RESERVE_FACT } from "../../copy/browser-state-copy.js";
import {
  CLARITY_BEFORE_CHOICE_ATTEMPT_FACT,
  CLARITY_BEFORE_CHOICE_PRECEPTS,
  CLARITY_BEFORE_CHOICE_TITLE,
} from "../../copy/clarity-before-choice-copy.js";
import { ReportBlock } from "../../ui/report-block.js";
import type { PublicAuditReport } from "../report-block.js";
import { selectSingleScore } from "./security-dimension-model.js";

/** `attempt`: P5 resta (dos cargas limpias). `reserve`: se observó algo que no permite afirmar más. */
export type ClarityBeforeChoiceModel = { kind: "attempt" | "reserve" };

/** El control P5 del informe, si su rúbrica lo tiene. Los informes anteriores no lo llevan. */
export function clarityControlOf(report: PublicAuditReport) {
  return report.policyVersion === "public-audit-published-report-v2"
    ? selectSingleScore(report)?.controls.find(({ controlId }) => controlId === "P5") : undefined;
}

export function selectClarityBeforeChoice(report: PublicAuditReport): ClarityBeforeChoiceModel | null {
  const control = clarityControlOf(report);
  if (control === undefined || report.policyVersion !== "public-audit-published-report-v2") return null;
  if (control.status === "failed") return { kind: "attempt" };
  const observed = publicAuditClarityRequestBeforeChoiceV1(report.evidence) ||
    report.clarityBeforeChoice?.loads.some(({ requestObserved }) => requestObserved) === true;
  return control.status === "not_evaluated" && observed ? { kind: "reserve" } : null;
}

export function ClarityBeforeChoiceBlock({ model }: { model: ClarityBeforeChoiceModel }) {
  return (
    <ReportBlock id="public-audit-clarity-before-choice" title={CLARITY_BEFORE_CHOICE_TITLE}>
      {model.kind === "attempt" ? (
        <>
          <p>{CLARITY_BEFORE_CHOICE_ATTEMPT_FACT}</p>
          <p>{CLARITY_BEFORE_CHOICE_PRECEPTS}</p>
        </>
      ) : <p>{BROWSER_STATE_CLARITY_RESERVE_FACT}</p>}
    </ReportBlock>
  );
}
