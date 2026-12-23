import { useId } from "react";
import { ANALYSIS_FAILURE_COPY as COPY } from "../copy/analysis-failure-copy.js";
import type { PublicAuditV2RequestApi } from "../public-audit-v2-admission-submit.js";
import { buildHistoryHref, PUBLIC_AUDIT_V2_ROUTE } from "../public-audit-v2-routes.js";
import { useRetryAnalysis } from "./use-retry-analysis.js";
import "./failure-actions.scss";

export type FailureActionsProps = {
  hostname: string;
  api: PublicAuditV2RequestApi;
  navigate: (href: string) => void;
};

/** «Reintentar» (mismo dominio), «Volver» y el historial. */
export function FailureActions({ hostname, api, navigate }: FailureActionsProps) {
  const hintId = useId();
  const { pending, error, retry } = useRetryAnalysis(api, hostname, navigate);
  return (
    <div className="ds-failure-actions">
      <div className="ds-failure-actions__row">
        {/* aria-disabled y no disabled: el botón no pierde el foco mientras envía. */}
        <button className="ds-failure-actions__retry" type="button" aria-disabled={pending} aria-describedby={hintId} onClick={() => void retry()}>
          {pending ? COPY.retrying : COPY.retry}
        </button>
        <a className="ds-failure-actions__back" href={PUBLIC_AUDIT_V2_ROUTE}>{COPY.back}</a>
      </div>
      {error !== null && <p className="ds-failure-actions__error" role="alert">{error}</p>}
      <p className="ds-failure-actions__hint" id={hintId}>{COPY.retryHint(hostname)}</p>
      <a className="ds-failure-actions__history" href={buildHistoryHref(hostname)}>{COPY.history}</a>
    </div>
  );
}
