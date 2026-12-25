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

function Panel({ requestState, onRequest }: { requestState: AnalysisRequestState | null; onRequest: () => void }) {
  return <AnalysisRequestPanel genericErrorMessage={GENERIC_ERROR} requestState={requestState} onRequest={onRequest} />;
}

const phrase = (action: string) =>
  `Al pulsar «${action}», visitaremos la web como lo haría cualquier persona y prepararemos un informe.`;

describe("AnalysisRequestPanel", () => {
  afterEach(cleanup);

  it("requests directly with the button and says what it will do, with the terms of use", () => {
    const onRequest = vi.fn();
    render(<Panel requestState={null} onRequest={onRequest} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    const button = screen.getByRole("button", { name: "Solicitar análisis" });
    expect(button).toHaveAccessibleDescription(phrase("Solicitar análisis"));
    expect(screen.getByRole("link", { name: "Condiciones de uso" }))
      .toHaveAttribute("href", "/desarrollo-seguro/condiciones-de-uso.html");
    fireEvent.click(button);
    expect(onRequest).toHaveBeenCalledOnce();
  });

  it.each(["loading", "queued", "running"] as const)("hides the panel while request state is %s", (requestState) => {
    const { container } = render(<Panel requestState={requestState} onRequest={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it.each(RETRYABLE_STATES)("presents %s as an alert with a direct retry action", (requestState, message) => {
    const onRequest = vi.fn();
    render(<Panel requestState={requestState} onRequest={onRequest} />);

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    const retryButton = screen.getByRole("button", { name: "Volver a solicitar análisis" });
    expect(retryButton).toHaveClass("ds-portal__analysis-retry");
    expect(retryButton).toHaveAccessibleDescription(phrase("Volver a solicitar análisis"));
    fireEvent.click(retryButton);
    expect(onRequest).toHaveBeenCalledOnce();
  });

  it.each([
    ["cached", "Este resultado corresponde a un informe ya existente. No se inicia un análisis nuevo con esta consulta."],
    ["rate_limited", "La solicitud está limitada temporalmente. Inténtalo más tarde."],
    ["capacity_reached", "La cola de análisis está completa. Inténtalo más tarde."],
    ["unavailable", "Esta dirección no está disponible para análisis."],
  ] as const)("presents %s as a status without retry controls", (requestState, message) => {
    const { container } = render(<Panel requestState={requestState} onRequest={vi.fn()} />);

    expect(screen.getByRole("status")).toHaveTextContent(message);
    expect(container.querySelector("button")).toBeNull();
  });
});
