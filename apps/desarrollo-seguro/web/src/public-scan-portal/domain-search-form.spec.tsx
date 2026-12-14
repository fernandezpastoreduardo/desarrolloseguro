import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { DOMAIN_ERROR_ID, DOMAIN_INPUT_ID, DomainSearchForm } from "./domain-search-form.js";

describe("DomainSearchForm", () => {
  afterEach(cleanup);

  it("renders the URL field, help, button and accessible relationships", () => {
    render(
      <DomainSearchForm
        domain="https://example.test/jobs"
        loading={false}
        invalid={false}
        inputRef={createRef<HTMLInputElement>()}
        onDomainChange={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    const input = screen.getByRole("textbox", { name: "URL HTTPS que quieres auditar" });
    expect(input).toHaveAttribute("id", DOMAIN_INPUT_ID);
    expect(input).toHaveAttribute("placeholder", "cualquierdominio.com");
    expect(input).toHaveAttribute("inputmode", "url");
    expect(input).toHaveAttribute("autocomplete", "url");
    expect(input).toHaveAttribute("aria-describedby", "ds-portal-help");
    expect(input).toHaveAttribute("aria-invalid", "false");
    expect(input).toHaveValue("https://example.test/jobs");
    expect(screen.getByText(
      "Si ya hay un informe, lo verás aquí. Si todavía no existe, iniciaremos la revisión de esta dirección y los recursos que permita el perfil.",
    )).toBeVisible();
    expect(screen.getByRole("button", { name: "Consultar informe" })).toBeEnabled();
    expect(document.querySelector("form.ds-portal__search")).toHaveAttribute("novalidate");
  });

  it("reports invalid input and changes its value through the supplied callback", () => {
    const onDomainChange = vi.fn();
    render(
      <DomainSearchForm
        domain="bad input"
        loading={false}
        invalid
        inputRef={createRef<HTMLInputElement>()}
        onDomainChange={onDomainChange}
        onSubmit={vi.fn()}
      />,
    );

    const input = screen.getByRole("textbox", { name: "URL HTTPS que quieres auditar" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute("aria-errormessage", DOMAIN_ERROR_ID);
    fireEvent.change(input, { target: { value: "https://example.test" } });
    expect(onDomainChange).toHaveBeenCalledWith("https://example.test");
  });

  it("submits through the supplied callback", () => {
    const onSubmit = vi.fn();
    render(
      <DomainSearchForm
        domain="example.test"
        loading={false}
        invalid={false}
        inputRef={createRef<HTMLInputElement>()}
        onDomainChange={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.submit(document.querySelector("form.ds-portal__search")!);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("disables the submit button and shows its spinner while loading", () => {
    render(
      <DomainSearchForm
        domain="example.test"
        loading
        invalid={false}
        inputRef={createRef<HTMLInputElement>()}
        onDomainChange={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Consultando el informe…" })).toBeDisabled();
    expect(document.querySelector(".ds-portal__spinner")).toHaveAttribute("aria-hidden", "true");
  });
});
