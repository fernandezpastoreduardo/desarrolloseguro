import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicSiteFooter, PublicSiteHeader } from "./public-navigation.js";

const EXPECTED_PUBLIC_LINKS = [
  ["Inicio", "/desarrollo-seguro/"],
  ["Qué hacemos", "/desarrollo-seguro/metodologia.html"],
  ["Para personas", "/desarrollo-seguro/para-personas.html"],
  ["Para empresas", "/desarrollo-seguro/para-empresas.html"],
  ["Actualidad", "/desarrollo-seguro/actualidad.html"],
] as const;

afterEach(cleanup);

describe("shared public navigation", () => {
  it("keeps the home links and destinations in the app header", () => {
    render(<PublicSiteHeader darkTheme={false} onToggleTheme={vi.fn()} />);

    const navigation = screen.getByRole("navigation", { name: "Navegación principal" });
    expect(within(navigation).getAllByRole("link").map((link) => [
      link.textContent?.trim(),
      link.getAttribute("href"),
    ])).toEqual(EXPECTED_PUBLIC_LINKS);
    expect(screen.getByRole("link", { name: "Analizar una web" })).toHaveAttribute("href", "/app/");
    expect(screen.getByRole("link", { name: "Desarrollo Seguro, inicio" })).toHaveAttribute(
      "href",
      "/desarrollo-seguro/",
    );
  });

  it("renders the same destinations and legal links as the static home footer", () => {
    render(<PublicSiteFooter />);

    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getAllByRole("link").map((link) => [
      link.textContent?.trim(),
      link.getAttribute("href"),
    ])).toEqual([
      ["DesarrolloSeguro", "/desarrollo-seguro/"],
      ...EXPECTED_PUBLIC_LINKS,
      ["Analizar una web", "/app/"],
      ["Política de privacidad", "/desarrollo-seguro/politica-de-privacidad.html"],
    ]);
    expect(footer).toHaveTextContent("© Desarrollo Seguro · desarrolloseguro.org");
  });

  it("loads the locally published brand icon in both header and footer", () => {
    render(
      <>
        <PublicSiteHeader darkTheme={false} onToggleTheme={vi.fn()} />
        <PublicSiteFooter />
      </>,
    );

    const brandImages = document.querySelectorAll<HTMLImageElement>(
      ".ds-public-shell-brand__isotype",
    );
    expect(brandImages).toHaveLength(2);
    for (const image of brandImages) {
      expect(image.getAttribute("src")).toBe(
        "/desarrollo-seguro/assets/desarrollo-seguro-isotype-v1.svg",
      );
    }
  });

  it("opens the mobile menu and lets the user close it", () => {
    render(<PublicSiteHeader darkTheme={false} onToggleTheme={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
    const mobileMenu = screen.getByRole("dialog", { name: "Navegación principal" });
    expect(mobileMenu).toHaveAttribute("open");
    expect(within(mobileMenu).getAllByRole("link").map(({ textContent }) => textContent?.trim())).toEqual([
      ...EXPECTED_PUBLIC_LINKS.map(([label]) => label),
      "Analizar una web",
    ]);
    fireEvent.click(within(mobileMenu).getByRole("button", { name: "Cerrar menú" }));
    expect(mobileMenu).not.toHaveAttribute("open");
  });

  it("passes the theme action through from both desktop and mobile controls", () => {
    const onToggleTheme = vi.fn();
    render(<PublicSiteHeader darkTheme onToggleTheme={onToggleTheme} />);

    fireEvent.click(screen.getByRole("button", { name: "Cambiar a modo claro" }));
    fireEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Navegación principal" }))
      .getByRole("button", { name: "Cambiar a modo claro" }));

    expect(onToggleTheme).toHaveBeenCalledTimes(2);
  });
});
