import type { PublicAuditAttemptedCategoryV1 } from "@desarrolloseguro/core";
import { publicAuditClarityRequestBeforeChoiceV1 } from "@desarrolloseguro/core/public-audit-clarity-before-choice-v1";
import { BROWSER_STATE_CLARITY_RESERVE_FACT } from "../../copy/browser-state-copy.js";
import {
  CLARITY_BEFORE_CHOICE_PRECEPTS,
  CLARITY_BEFORE_CHOICE_TITLE,
  clarityAttemptFact,
} from "../../copy/clarity-before-choice-copy.js";
import { EVIDENCE_NOT_STORED } from "../../copy/before-choice-connections-copy.js";
import { ReportBlock } from "../../ui/report-block.js";
import type { PublicAuditReport } from "../report-block.js";
import { selectSingleScore } from "./security-dimension-model.js";

/**
 * `attempt`: hubo un envío abortado (con `accredited`, P5 resta: dos cargas limpias). `reserve`: hubo una comunicación
 * que no permite afirmar más. Un intento nunca se describe como comunicación observada (dictamen 52).
 */
export type ClarityBeforeChoiceModel =
  | { kind: "attempt"; categories: readonly PublicAuditAttemptedCategoryV1[]; accredited: boolean; unstored?: true }
  | { kind: "reserve" };

/** El control P5 del informe, si su rúbrica lo tiene. Los informes anteriores no lo llevan. */
export function clarityControlOf(report: PublicAuditReport) {
  return report.policyVersion === "public-audit-published-report-v2"
    ? selectSingleScore(report)?.controls.find(({ controlId }) => controlId === "P5") : undefined;
}

export function selectClarityBeforeChoice(report: PublicAuditReport): ClarityBeforeChoiceModel | null {
  const control = clarityControlOf(report);
  if (control === undefined || report.policyVersion !== "public-audit-published-report-v2") return null;
  if (control.status !== "failed" && control.status !== "not_evaluated") return null;
  const rows = report.evidence.flatMap((row) => row.type === "third_party_request" && row.phase === "before_consent" &&
    row.documentedEndpoint === "clarity_collect" && row.outcome === "blocked" ? [row] : []);
  const loads = report.clarityBeforeChoice?.loads ?? [];
  const attempts = [...rows.map((row) => row.attemptedCategories ?? []), ...loads.flatMap(({ categories }) =>
    categories === null ? [] : [categories])];
  const accredited = control.status === "failed";
  if (accredited || attempts.length > 0) {
    return { kind: "attempt", categories: attempts.flat(), accredited,
      ...(control.observation === "evidence_not_stored" ? { unstored: true as const } : {}) };
  }
  const observed = publicAuditClarityRequestBeforeChoiceV1(report.evidence) ||
    loads.some(({ requestObserved }) => requestObserved);
  return observed ? { kind: "reserve" } : null;
}

export function ClarityBeforeChoiceBlock({ model }: { model: ClarityBeforeChoiceModel }) {
  return (
    <ReportBlock id="public-audit-clarity-before-choice" title={CLARITY_BEFORE_CHOICE_TITLE}>
      {model.kind === "attempt" ? (
        <>
          <p>{clarityAttemptFact(model.categories)}</p>
          {model.unstored ? <p>{EVIDENCE_NOT_STORED}</p> : null}
          {model.accredited ? <p>{CLARITY_BEFORE_CHOICE_PRECEPTS}</p> : null}
        </>
      ) : <p>{BROWSER_STATE_CLARITY_RESERVE_FACT}</p>}
    </ReportBlock>
  );
}
