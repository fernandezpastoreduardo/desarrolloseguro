import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FactCard } from "./fact-card.js";

describe("FactCard", () => {
  afterEach(cleanup);

  it("se nombra con su título y muestra el nivel y la fase como texto", () => {
    render(<FactCard id="f1" level="pending-confirmation" heading="Título" phase="Tras rechazar"><p>Contenido</p></FactCard>);
    const card = screen.getByRole("article", { name: "Título" });
    expect(card).toHaveAttribute("data-level", "pending-confirmation");
    expect(card).toHaveTextContent("Pendiente de confirmar");
    expect(card).toHaveTextContent("Tras rechazar");
    expect(screen.getByRole("heading", { level: 3, name: "Título" })).toBeInTheDocument();
  });

  it("solo el nivel legal acreditado usa el rojo de infracción", () => {
    const { container, rerender } = render(<FactCard id="f1" level="legal-proven" heading="T">x</FactCard>);
    expect(container.querySelector(".ds-report-chip--fail")).not.toBeNull();
    rerender(<FactCard id="f1" level="review-hint" heading="T">x</FactCard>);
    expect(container.querySelector(".ds-report-chip--fail")).toBeNull();
  });

  it("no añade fase cuando no se indica", () => {
    const { container } = render(<FactCard id="f1" level="measured-fact" heading="T">x</FactCard>);
    expect(container.querySelectorAll(".ds-report-chip")).toHaveLength(1);
  });
});
