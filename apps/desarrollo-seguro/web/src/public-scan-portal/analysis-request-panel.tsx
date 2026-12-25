import { AuthorizationCheckbox } from "../public-audit-v2/authorization-checkbox.js";
import type { AuthorizationConfirmation } from "../public-audit-v2/use-authorization-confirmation.js";
import { ANALYSIS_AUTHORIZATION_COPY } from "./analysis-authorization-copy.js";
import { ANALYSIS_REQUEST_STATES } from "./public-scan-contract.js";

export type AnalysisRequestState =
  | (typeof ANALYSIS_REQUEST_STATES)[number]
  | "loading"
  | "error"
  | "failed"
  | "poll_error"
  | "poll_timeout"
  | "admission_lost";

const ANALYSIS_REQUEST_MESSAGES: Record<string, string> = {
  queued: "La solicitud está en cola. El análisis empezará cuando haya un turno disponible.",
  running: "Estamos comprobando la dirección. Puede tardar unos minutos; te avisaremos cuando el informe esté listo.",
  cached: "Ya hay un informe reciente disponible. Vuelve a consultar esta dirección.",
  rate_limited: "La solicitud está limitada temporalmente. Inténtalo más tarde.",
  capacity_reached: "La cola de análisis está completa. Inténtalo más tarde.",
  unavailable: "Esta dirección no está disponible para análisis.",
  error: "No se ha podido registrar la solicitud. Inténtalo más tarde.",
  poll_error:
    "No se pudo actualizar el estado automáticamente. Consulta esta dirección de nuevo dentro de un momento.",
  poll_timeout:
    "Todavía no hay un informe nuevo. Consulta esta dirección de nuevo dentro de un momento.",
  admission_lost:
    "La solicitud se aceptó, pero el estado no muestra ningún trabajo activo ni un informe nuevo. No se puede confirmar el análisis; puedes volver a solicitarlo.",
  failed: "El análisis terminó sin generar un informe. Puedes volver a intentarlo.",
};

type AnalysisRequestPanelProps = {
  authorization: AuthorizationConfirmation;
  genericErrorMessage: string;
  requestState: AnalysisRequestState | null;
  onRequest: () => void;
};

export function AnalysisRequestPanel({
  authorization,
  genericErrorMessage,
  requestState,
  onRequest,
}: AnalysisRequestPanelProps) {
  if (requestState !== null && ["loading", "queued", "running"].includes(requestState)) return null;
  const retry = requestState !== null && isRetryableAnalysisRequestState(requestState);
  if (requestState !== null && !retry) {
    return (
      <p className="ds-portal__analysis-status" role="status">
        {getAnalysisRequestMessage(requestState, genericErrorMessage)}
      </p>
    );
  }

  function request(): void {
    if (authorization.confirm()) onRequest();
    else authorization.focus();
  }

  return (
    <div className={retry ? "ds-portal__analysis-status" : "ds-portal__analysis-request"}>
      {retry && (
        <p className="ds-portal__failure" role="alert">
          {getAnalysisRequestMessage(requestState, genericErrorMessage)}
        </p>
      )}
      <AuthorizationCheckbox confirmation={authorization} copy={ANALYSIS_AUTHORIZATION_COPY} />
      <button className={retry ? "ds-portal__analysis-retry" : undefined} type="button" onClick={request}>
        {retry ? "Volver a solicitar análisis" : "Solicitar análisis"}
      </button>
    </div>
  );
}

function isRetryableAnalysisRequestState(
  requestState: AnalysisRequestState,
): boolean {
  return [
    "error",
    "poll_error",
    "poll_timeout",
    "admission_lost",
    "failed",
  ].includes(requestState);
}

function getAnalysisRequestMessage(
  state: AnalysisRequestState,
  genericErrorMessage: string,
): string {
  if (state === "loading") return "Estamos registrando la solicitud. Puede tardar unos segundos.";
  return ANALYSIS_REQUEST_MESSAGES[state] ?? genericErrorMessage;
}
