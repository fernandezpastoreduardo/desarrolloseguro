import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAuthorizationConfirmation } from "../public-audit-v2/use-authorization-confirmation.js";
import { AnalysisRequestPanel, type AnalysisRequestState } from "./analysis-request-panel.js";

const GENERIC_ERROR = "No se ha podido consultar el informe. Inténtalo de nuevo más tarde.";
const LABEL = "Confirmo que soy titular del sitio o que tengo autorización para solicitar este análisis.";
const MISSING = "Debes confirmar que eres titular del sitio o que tienes autorización para solicitar este análisis. El análisis no se iniciará hasta que confirmes esta autorización.";

const RETRYABLE_STATES: Array<[AnalysisRequestState, string]> = [
  ["error", "No se ha podido registrar la solicitud. Inténtalo más tarde."],
  ["poll_error", "No se pudo actualizar el estado automáticamente. Consulta esta dirección de nuevo dentro de un momento."],
  ["poll_timeout", "Todavía no hay un informe nuevo. Consulta esta dirección de nuevo dentro de un momento."],
  ["admission_lost", "La solicitud se aceptó, pero el estado no muestra ningún trabajo activo ni un informe nuevo. No se puede confirmar el análisis; puedes volver a solicitarlo."],
  ["failed", "El análisis terminó sin generar un informe. Puedes volver a intentarlo."],
];

function Panel({ requestState, onRequest }: { requestState: AnalysisRequestState | null; onRequest: () => void }) {
  const authorization = useAuthorizationConfirmation();
  return (
    <AnalysisRequestPanel
      authorization={authorization}
      genericErrorMessage={GENERIC_ERROR}
      requestState={requestState}
      onRequest={onRequest}
    />
  );
}

describe("AnalysisRequestPanel", () => {
  afterEach(cleanup);

  it("requests nothing until the authorization is checked and explains why next to it", () => {
    const onRequest = vi.fn();
    render(<Panel requestState={null} onRequest={onRequest} />);
    const checkbox = screen.getByRole("checkbox", { name: LABEL });
    expect(checkbox).not.toBeChecked();
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Solicitar análisis" }));
    expect(onRequest).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(MISSING);
    expect(checkbox).toHaveFocus();

    fireEvent.click(checkbox);
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Solicitar análisis" }));
    expect(onRequest).toHaveBeenCalledOnce();
  });

  it.each(["loading", "queued", "running"] as const)("hides the panel while request state is %s", (requestState) => {
    const { container } = render(<Panel requestState={requestState} onRequest={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each(RETRYABLE_STATES)("presents %s as an alert with a confirmed retry action", (requestState, message) => {
    const onRequest = vi.fn();
    render(<Panel requestState={requestState} onRequest={onRequest} />);

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    const retryButton = screen.getByRole("button", { name: "Volver a solicitar análisis" });
    expect(retryButton).toHaveClass("ds-portal__analysis-retry");
    fireEvent.click(retryButton);
    expect(onRequest).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: LABEL }));
    fireEvent.click(retryButton);
    expect(onRequest).toHaveBeenCalledOnce();
  });

  it.each([
    ["cached", "Ya hay un informe reciente disponible. Vuelve a consultar esta dirección."],
    ["rate_limited", "La solicitud está limitada temporalmente. Inténtalo más tarde."],
    ["capacity_reached", "La cola de análisis está completa. Inténtalo más tarde."],
    ["unavailable", "Esta dirección no está disponible para análisis."],
  ] as const)("presents %s as a status without retry controls", (requestState, message) => {
    const { container } = render(<Panel requestState={requestState} onRequest={vi.fn()} />);

    expect(screen.getByRole("status")).toHaveTextContent(message);
    expect(container.querySelector("button")).toBeNull();
  });
});
