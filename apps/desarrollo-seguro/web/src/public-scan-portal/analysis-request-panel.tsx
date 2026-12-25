import { useId } from "react";
import { AnalysisRequestNotice } from "../analysis-notice/analysis-request-notice.js";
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
  cached: "Este resultado corresponde a un informe ya existente. No se inicia un análisis nuevo con esta consulta.",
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
  genericErrorMessage: string;
  requestState: AnalysisRequestState | null;
  onRequest: () => void;
};

export function AnalysisRequestPanel({
  genericErrorMessage,
  requestState,
  onRequest,
}: AnalysisRequestPanelProps) {
  const noticeId = useId();
  if (requestState !== null && ["loading", "queued", "running"].includes(requestState)) return null;
  const retry = requestState !== null && isRetryableAnalysisRequestState(requestState);
  if (requestState !== null && !retry) {
    return (
      <p className="ds-portal__analysis-status" role="status">
        {getAnalysisRequestMessage(requestState, genericErrorMessage)}
      </p>
    );
  }

  const action = retry ? "Volver a solicitar análisis" : "Solicitar análisis";
  return (
    <div className={retry ? "ds-portal__analysis-status" : "ds-portal__analysis-request"}>
      {retry && (
        <p className="ds-portal__failure" role="alert">
          {getAnalysisRequestMessage(requestState, genericErrorMessage)}
        </p>
      )}
      <button aria-describedby={noticeId} className={retry ? "ds-portal__analysis-retry" : undefined} type="button" onClick={onRequest}>
        {action}
      </button>
      <AnalysisRequestNotice action={action} id={noticeId} />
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
