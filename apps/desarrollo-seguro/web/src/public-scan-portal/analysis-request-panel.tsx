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
  authorizationConfirmed: boolean;
  genericErrorMessage: string;
  onAuthorizationChange: (confirmed: boolean) => void;
  requestState: AnalysisRequestState | null;
  onRequest: () => void;
};

export function AnalysisRequestPanel({
  authorizationConfirmed,
  genericErrorMessage,
  onAuthorizationChange,
  requestState,
  onRequest,
}: AnalysisRequestPanelProps) {
  if (requestState !== null) {
    if (["loading", "queued", "running"].includes(requestState)) return null;
    if (isRetryableAnalysisRequestState(requestState)) {
      return (
        <div className="ds-portal__analysis-status">
          <p className="ds-portal__failure" role="alert">
            {getAnalysisRequestMessage(requestState, genericErrorMessage)}
          </p>
          <button className="ds-portal__analysis-retry" type="button" onClick={onRequest}>
            Volver a solicitar análisis
          </button>
        </div>
      );
    }
    return (
      <p className="ds-portal__analysis-status" role="status">
        {getAnalysisRequestMessage(requestState, genericErrorMessage)}
      </p>
    );
  }

  return (
    <div className="ds-portal__analysis-request">
      <label>
        <input
          type="checkbox"
          checked={authorizationConfirmed}
          onChange={(event) => onAuthorizationChange(event.currentTarget.checked)}
        />
        Confirmo que tengo autorización para solicitar este análisis.
      </label>
      <button
        type="button"
        disabled={!authorizationConfirmed}
        onClick={onRequest}
      >
        Solicitar análisis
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
