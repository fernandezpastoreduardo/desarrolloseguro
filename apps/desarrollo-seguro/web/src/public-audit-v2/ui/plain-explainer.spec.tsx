import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PlainExplainer } from "./plain-explainer.js";

describe("PlainExplainer", () => {
  afterEach(cleanup);

  it("antepone «Qué significa.» por defecto y pinta el texto recibido", () => {
    const { container } = render(<PlainExplainer text="Lo medimos nosotros." />);
    expect(screen.getByText("Qué significa.")).toBeVisible();
    expect(container.textContent).toBe("Qué significa. Lo medimos nosotros.");
  });

  it("admite el encabezado «Por qué importa.»", () => {
    const { container } = render(<PlainExplainer kind="why-it-matters" text="Afecta a tu privacidad." />);
    expect(container.textContent).toBe("Por qué importa. Afecta a tu privacidad.");
  });
});
