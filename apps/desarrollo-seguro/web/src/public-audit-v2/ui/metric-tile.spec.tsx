import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MetricTile } from "./metric-tile.js";

afterEach(cleanup);

describe("MetricTile", () => {
  it("medido muestra cifra, unidad y etiqueta", () => {
    render(<MetricTile state="measured" value="2,1" unit="s" label="Primer contenido (FCP)" />);
    expect(screen.getByText("2,1")).toBeInTheDocument();
    expect(screen.getByText("s")).toBeInTheDocument();
    expect(screen.getByText("Primer contenido (FCP)")).toBeInTheDocument();
  });

  it("medido con cero muestra el cero (un cero medido es un dato)", () => {
    render(<MetricTile state="measured" value="0" label="cookies antes de elegir" />);
    expect(screen.getByText("0")).toBeInTheDocument();
  });

  it("con texto de sustitución («Sin dato») lo muestra visible, sin cifra ni «—» y sin la coletilla «no medido»", () => {
    const { container } = render(<MetricTile state="not-measured" label="Bloqueo (TBT)" placeholder="Sin dato" />);
    expect(container.querySelector(".ds-metric-tile__figure")).not.toHaveAttribute("aria-hidden");
    expect(container).toHaveTextContent("Sin dato");
    expect(container).not.toHaveTextContent("—");
    expect(container).not.toHaveTextContent("no medido");
    expect(container.querySelector(".ds-metric-tile__unit")).toBeNull();
  });

  it("no medido no muestra ninguna cifra: solo «—» oculto a lectores y «no medido» en texto", () => {
    const { container } = render(<MetricTile state="not-measured" label="Almacenamiento web" />);
    expect(container.querySelector(".ds-metric-tile__figure")).toHaveAttribute("aria-hidden", "true");
    expect(container.textContent).toContain("Almacenamiento web: no medido");
    expect(container.textContent?.match(/\d/)).toBeNull();
    expect(container.firstElementChild).toHaveClass("ds-metric-tile--not-measured");
  });

  it("ignora en ejecución una cifra pasada a una ficha no medida", () => {
    const props = { state: "not-measured", label: "TBT", value: "9" } as unknown as Parameters<typeof MetricTile>[0];
    const { container } = render(<MetricTile {...props} />);
    expect(container.textContent).not.toContain("9");
  });

  it("marca el tono de infracción solo cuando se pide", () => {
    const { container, rerender } = render(<MetricTile state="measured" value="1" label="Incumplimiento legal acreditado" />);
    expect(container.firstElementChild).not.toHaveClass("ds-metric-tile--fail");
    rerender(<MetricTile state="measured" value="1" tone="fail" label="Incumplimiento legal acreditado" />);
    expect(container.firstElementChild).toHaveClass("ds-metric-tile--fail");
  });

  it("admite role listitem para usarse en una lista", () => {
    render(<div role="list"><MetricTile role="listitem" state="measured" value="7" label="cookies" /></div>);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});
