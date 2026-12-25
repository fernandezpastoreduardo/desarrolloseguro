import { useId } from "react";
import { AnalysisRequestNotice } from "../../analysis-notice/analysis-request-notice.js";
import type { PublicAuditV2RequestApi } from "../public-audit-v2-admission-submit.js";
import { buildHistoryHref, PUBLIC_AUDIT_V2_ROUTE } from "../public-audit-v2-routes.js";
import { useRetryAnalysis } from "./use-retry-analysis.js";

export type FailureActionsProps = {
  hostname: string;
  api: PublicAuditV2RequestApi;
  navigate: (href: string) => void;
};

/**
 * «Reintentar» (mismo dominio), «Solicitar de nuevo» y el historial. Nunca reintenta solo; como «Reintentar» pide un
 * análisis nuevo, lleva la misma frase que la entrada.
 */
export function FailureActions({ hostname, api, navigate }: FailureActionsProps) {
  const { pending, error, retry } = useRetryAnalysis(api, hostname, navigate);
  const noticeId = useId();

  return (
    <>
      <div className="ds-progress-notice__actions">
        {/* aria-disabled y no disabled: el botón no pierde el foco mientras envía. */}
        <button className="ds-progress-notice__button" type="button" aria-describedby={noticeId} aria-disabled={pending} onClick={() => void retry()}>
          {pending ? "Reintentando…" : "Reintentar"}
        </button>
        <a href={PUBLIC_AUDIT_V2_ROUTE}>Solicitar de nuevo</a>
        <a href={buildHistoryHref(hostname)}>Consultar historial</a>
      </div>
      <AnalysisRequestNotice action="Reintentar" id={noticeId} />
      {error !== null && <p className="ds-progress-notice__error" role="alert">{error}</p>}
    </>
  );
}
