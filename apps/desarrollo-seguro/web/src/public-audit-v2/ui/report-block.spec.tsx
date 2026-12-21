import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ReportBlock } from "./report-block.js";
import { TechnicalDetails } from "./technical-details.js";

describe("ReportBlock", () => {
  afterEach(cleanup);

  it("es una región con nombre accesible igual a su h2 y usa el id recibido", () => {
    const { container } = render(<ReportBlock id="cookies-before-choice" title="Cookies antes de elegir" />);
    const region = screen.getByRole("region", { name: "Cookies antes de elegir" });
    expect(region).toHaveAttribute("id", "cookies-before-choice");
    expect(container.querySelector("section")).toBe(region);
    expect(within(region).getByRole("heading", { level: 2, name: "Cookies antes de elegir" })).toBeVisible();
  });

  it("con nameIncludesEyebrow el nombre accesible incluye eyebrow y título", () => {
    render(<ReportBlock id="repetido" eyebrow="Fase A" title="Título" nameIncludesEyebrow />);
    expect(screen.getByRole("region", { name: "Fase A Título" })).toHaveAttribute("id", "repetido");
  });

  it("muestra eyebrow, frase «Qué significa», estado y contenido en ese orden", () => {
    const { container } = render(
      <ReportBlock id="b" eyebrow="Navegador" title="Título" meaning="Texto llano." state="not-measured">
        <p>contenido</p>
      </ReportBlock>,
    );
    expect(container.textContent).toBe("NavegadorTítuloNo medidoQué significa. Texto llano.contenido");
  });

  it("muestra el nivel y el estado juntos cuando existen", () => {
    render(<ReportBlock id="b" title="T" level="pending-confirmation" state="incomplete" />);
    expect(screen.getByText("Pendiente de confirmar")).toBeVisible();
    expect(screen.getByText("Incompleto")).toBeVisible();
  });

  it("solo el nivel «incumplimiento legal acreditado» marca el bloque como infracción", () => {
    const { container, rerender } = render(<ReportBlock id="b" title="T" level="legal-proven" />);
    expect(container.querySelector("section")).toHaveAttribute("data-level", "legal-proven");
    rerender(<ReportBlock id="b" title="T" level="measured-fact" />);
    expect(container.querySelector("section")).toHaveAttribute("data-level", "measured-fact");
    rerender(<ReportBlock id="b" title="T" />);
    expect(container.querySelector("section")).not.toHaveAttribute("data-level");
  });

  it("coloca el detalle técnico cerrado al pie, tras el contenido", () => {
    const { container } = render(
      <ReportBlock id="b" title="T" technical={<TechnicalDetails summary="Detalle técnico">raw</TechnicalDetails>}>
        <p>contenido</p>
      </ReportBlock>,
    );
    const section = container.querySelector("section");
    expect(section?.lastElementChild?.tagName).toBe("DETAILS");
    expect(section?.lastElementChild).not.toHaveAttribute("open");
  });

  it("pinta el pictograma recibido en la cabecera", () => {
    const { container } = render(
      <ReportBlock id="b" title="T" pictogram={<svg data-testid="pic" aria-hidden="true" />} />,
    );
    expect(container.querySelector(".ds-report-block__header > svg")).not.toBeNull();
  });
});
