import { AuthorizationCheckbox } from "../authorization-checkbox.js";
import type { PublicAuditV2RequestApi } from "../public-audit-v2-admission-submit.js";
import { buildHistoryHref, PUBLIC_AUDIT_V2_ROUTE } from "../public-audit-v2-routes.js";
import { useAuthorizationConfirmation } from "../use-authorization-confirmation.js";
import { useRetryAnalysis } from "./use-retry-analysis.js";

export type FailureActionsProps = {
  hostname: string;
  api: PublicAuditV2RequestApi;
  navigate: (href: string) => void;
};

/**
 * «Reintentar» (mismo dominio), «Solicitar de nuevo» y el historial. Nunca reintenta solo, y «Reintentar» exige la
 * misma confirmación que la entrada porque pide un análisis nuevo.
 */
export function FailureActions({ hostname, api, navigate }: FailureActionsProps) {
  const { pending, error, retry } = useRetryAnalysis(api, hostname, navigate);
  const authorization = useAuthorizationConfirmation();

  function onRetry(): void {
    if (authorization.confirm()) void retry();
    else authorization.focus();
  }

  return (
    <>
      <AuthorizationCheckbox confirmation={authorization} />
      <div className="ds-progress-notice__actions">
        {/* aria-disabled y no disabled: el botón no pierde el foco mientras envía. */}
        <button className="ds-progress-notice__button" type="button" aria-disabled={pending} onClick={onRetry}>
          {pending ? "Reintentando…" : "Reintentar"}
        </button>
        <a href={PUBLIC_AUDIT_V2_ROUTE}>Solicitar de nuevo</a>
        <a href={buildHistoryHref(hostname)}>Consultar historial</a>
      </div>
      {error !== null && <p className="ds-progress-notice__error" role="alert">{error}</p>}
    </>
  );
}
