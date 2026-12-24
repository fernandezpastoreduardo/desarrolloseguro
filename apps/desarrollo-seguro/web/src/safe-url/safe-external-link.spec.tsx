import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExternalLink } from "./safe-external-link.js";

describe("ExternalLink", () => {
  it("renderiza un enlace externo seguro para https", () => {
    render(<ExternalLink url="https://example.org/doc">Documento</ExternalLink>);
    const link = screen.getByRole("link", { name: "Documento" });
    expect(link.getAttribute("href")).toBe("https://example.org/doc");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it.each([
    ["javascript:", "javascript:alert(1)"],
    ["data:", "data:text/html,hola"],
    ["http:", "http://example.org/doc"],
    ["vacío", ""],
    ["ausente", null],
  ])("no genera enlace para %s y muestra solo el texto", (_label, url) => {
    const { container } = render(<ExternalLink url={url}>Documento</ExternalLink>);
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).toBe("Documento");
  });
});
