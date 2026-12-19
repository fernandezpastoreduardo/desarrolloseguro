import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Pictogram } from "./pictogram.js";
import { PICTOGRAM_SHAPES, type PictogramName } from "./pictogram-shapes.js";

afterEach(cleanup);

describe("Pictogram", () => {
  it.each(Object.keys(PICTOGRAM_SHAPES) as PictogramName[])("pinta %s como SVG decorativo 112x72 con trazo 2", (name) => {
    const { container } = render(<Pictogram name={name} />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("viewBox", "0 0 112 72");
    expect(svg).toHaveAttribute("width", "112");
    expect(svg).toHaveAttribute("height", "72");
    expect(svg?.querySelector("g")).toHaveAttribute("stroke-width", "2");
    expect(svg?.querySelectorAll("path, rect, circle").length).toBeGreaterThan(0);
  });

  it("usa el acento por defecto y el tono de infracción solo si se pide", () => {
    const { container, rerender } = render(<Pictogram name="cookie" />);
    expect(container.querySelector("svg")).toHaveClass("ds-pictogram--accent");
    rerender(<Pictogram name="cookie" tone="bad" />);
    expect(container.querySelector("svg")).toHaveClass("ds-pictogram--bad");
  });

  it("no aporta texto accesible", () => {
    const { container } = render(<Pictogram name="shield" />);
    expect(container.textContent).toBe("");
  });
});
