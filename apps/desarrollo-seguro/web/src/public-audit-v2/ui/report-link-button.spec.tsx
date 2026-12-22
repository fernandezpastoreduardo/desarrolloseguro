import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportLinkButton } from "./report-link-button.js";

describe("ReportLinkButton", () => {
  afterEach(cleanup);

  it("es un botón nativo sin href, con flecha decorativa oculta a lectores de pantalla", () => {
    const onClick = vi.fn();
    const { container } = render(<ReportLinkButton onClick={onClick}>Ir al detalle</ReportLinkButton>);
    const button = screen.getByRole("button", { name: "Ir al detalle" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).not.toHaveAttribute("href");
    expect(container.querySelector("a")).toBeNull();
    expect(container.querySelector("[aria-hidden='true']")?.textContent).toBe("↓");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
