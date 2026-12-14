import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnalysisRequestPanel, type AnalysisRequestState } from "./analysis-request-panel.js";

const GENERIC_ERROR = "No se ha podido consultar el informe. Inténtalo de nuevo más tarde.";

const RETRYABLE_STATES: Array<[AnalysisRequestState, string]> = [
  ["error", "No se ha podido registrar la solicitud. Inténtalo más tarde."],
  ["poll_error", "No se pudo actualizar el estado automáticamente. Consulta esta dirección de nuevo dentro de un momento."],
  ["poll_timeout", "Todavía no hay un informe nuevo. Consulta esta dirección de nuevo dentro de un momento."],
  ["admission_lost", "La solicitud se aceptó, pero el estado no muestra ningún trabajo activo ni un informe nuevo. No se puede confirmar el análisis; puedes volver a solicitarlo."],
  ["failed", "El análisis terminó sin generar un informe. Puedes volver a intentarlo."],
];

describe("AnalysisRequestPanel", () => {
  afterEach(cleanup);

  it("keeps authorization explicit and only enables the request after confirmation", () => {
    const onAuthorizationChange = vi.fn();
    const onRequest = vi.fn();
    const { rerender } = render(
      <AnalysisRequestPanel
        authorizationConfirmed={false}
        genericErrorMessage={GENERIC_ERROR}
        onAuthorizationChange={onAuthorizationChange}
        requestState={null}
        onRequest={onRequest}
      />,
    );

    const checkbox = screen.getByRole("checkbox", {
      name: "Confirmo que tengo autorización para solicitar este análisis.",
    });
    const requestButton = screen.getByRole("button", { name: "Solicitar análisis" });
    expect(checkbox).not.toBeChecked();
    expect(requestButton).toBeDisabled();

    fireEvent.click(checkbox);
    expect(onAuthorizationChange).toHaveBeenCalledWith(true);

    rerender(
      <AnalysisRequestPanel
        authorizationConfirmed
        genericErrorMessage={GENERIC_ERROR}
        onAuthorizationChange={onAuthorizationChange}
        requestState={null}
        onRequest={onRequest}
      />,
    );
    const enabledRequestButton = screen.getByRole("button", { name: "Solicitar análisis" });
    expect(enabledRequestButton).toBeEnabled();
    fireEvent.click(enabledRequestButton);
    expect(onRequest).toHaveBeenCalledOnce();
  });

  it.each(["loading", "queued", "running"] as const)(
    "hides the panel while request state is %s",
    (requestState) => {
      const { container } = render(
        <AnalysisRequestPanel
          authorizationConfirmed
          genericErrorMessage={GENERIC_ERROR}
          onAuthorizationChange={vi.fn()}
          requestState={requestState}
          onRequest={vi.fn()}
        />,
      );
      expect(container).toBeEmptyDOMElement();
    },
  );

  it.each(RETRYABLE_STATES)("presents %s as an alert with a retry action", (requestState, message) => {
    const onRequest = vi.fn();
    render(
      <AnalysisRequestPanel
        authorizationConfirmed={false}
        genericErrorMessage={GENERIC_ERROR}
        onAuthorizationChange={vi.fn()}
        requestState={requestState}
        onRequest={onRequest}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    const retryButton = screen.getByRole("button", { name: "Volver a solicitar análisis" });
    expect(retryButton).toHaveClass("ds-portal__analysis-retry");
    fireEvent.click(retryButton);
    expect(onRequest).toHaveBeenCalledOnce();
  });

  it.each([
    ["cached", "Ya hay un informe reciente disponible. Vuelve a consultar esta dirección."],
    ["rate_limited", "La solicitud está limitada temporalmente. Inténtalo más tarde."],
    ["capacity_reached", "La cola de análisis está completa. Inténtalo más tarde."],
    ["unavailable", "Esta dirección no está disponible para análisis."],
  ] as const)("presents %s as a status without retry controls", (requestState, message) => {
    const { container } = render(
      <AnalysisRequestPanel
        authorizationConfirmed={false}
        genericErrorMessage={GENERIC_ERROR}
        onAuthorizationChange={vi.fn()}
        requestState={requestState}
        onRequest={vi.fn()}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(message);
    expect(container.querySelector("button")).toBeNull();
  });
});
