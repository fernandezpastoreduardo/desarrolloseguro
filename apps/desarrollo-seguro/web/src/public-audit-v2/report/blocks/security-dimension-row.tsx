import { SESSION_COOKIE_ADVICE_V1 } from "@desarrolloseguro/core/public-audit-recognized-session-cookies-v1";
import { PROVISIONAL_UNAVAILABLE_TEXT_V1 } from "@desarrolloseguro/core/public-audit-security-dimension-v1";
import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import { SCORE_V3_COPY, scoreCoverageSentence } from "../../copy/score-v3-copy.js";
import { SECURITY_DIMENSION_COPY } from "../../copy/security-dimension-copy.js";
import { ScoreRing } from "../../ui/score-ring.js";
import type { DimensionSummaryItem } from "./dimension-summary-model.js";
import type { SecurityCardState } from "./security-dimension-model.js";

/** Fila «Seguridad» cuando el informe trae la dimensión. Sin cifra publicable nunca pinta un anillo lleno ni un cero. */
export function SecurityDimensionRow({ item, state }: { item: DimensionSummaryItem; state: SecurityCardState }) {
  return (
    <li className="ds-dimension-summary__item" data-dimension={item.key} data-state={state.kind === "measured" ? "scored" : state.kind}>
      <span className="ds-dimension-summary__name">{item.name}</span>
      {state.kind === "measured"
        ? <MeasuredSecurity name={item.name} state={state} />
        : <UnscoredSecurity state={state} />}
      <SessionCookieAdvice advice={state.cookieAdvice ?? []} />
    </li>
  );
}

function MeasuredSecurity({ name, state }: { name: string; state: Extract<SecurityCardState, { kind: "measured" }> }) {
  return (
    <>
      <ScoreRing score={state.score} label={name} size="sm" />
      <span className="ds-dimension-summary__state">{SECURITY_DIMENSION_COPY.measured}</span>
      {state.measured < state.applicable
        ? (
          <>
            <span className="ds-dimension-summary__state">{SCORE_V3_COPY.provisionalLabel}</span>
            <span className="ds-dimension-summary__note">{scoreCoverageSentence(state.measured, state.applicable)}</span>
          </>
        )
        : null}
      {state.countsInGlobal ? null : <span className="ds-dimension-summary__note">{SECURITY_DIMENSION_COPY.notInGlobalScore}</span>}
    </>
  );
}

function UnscoredSecurity({ state }: { state: Exclude<SecurityCardState, { kind: "measured" }> }) {
  return (
    <>
      <span className="ds-dimension-summary__separator">{DIMENSION_SUMMARY_COPY.screenReaderSeparator}</span>
      <svg className="ds-dimension-summary__ring" viewBox="0 0 84 84" aria-hidden="true" focusable="false">
        <circle cx="42" cy="42" r="32" />
      </svg>
      <span className="ds-dimension-summary__state">
        {state.kind === "not_applicable" ? DIMENSION_SUMMARY_COPY.published.notApplicable : DIMENSION_SUMMARY_COPY.published.notEvaluated}
      </span>
      {state.kind === "not_evaluated" && state.scoreWithheld
        ? <>{" "}<span className="ds-dimension-summary__note">{PROVISIONAL_UNAVAILABLE_TEXT_V1}</span></>
        : null}
    </>
  );
}

/** Qué cookie de sesión, qué atributo le falta y qué hacer. Sin carencias no se pinta nada. */
function SessionCookieAdvice({ advice }: { advice: NonNullable<SecurityCardState["cookieAdvice"]> }) {
  if (advice.length === 0) return null;
  return (
    <div className="ds-dimension-summary__advice">
      <p className="ds-dimension-summary__advice-heading">{SECURITY_DIMENSION_COPY.cookieAdviceHeading}</p>
      <ul>
        {advice.map((cookie) => (
          <li key={cookie.name}>
            <strong>{cookie.name}</strong> ({cookie.technology})
            <ul>{cookie.missing.map((attribute) => <li key={attribute}>{SESSION_COOKIE_ADVICE_V1[attribute]}</li>)}</ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
