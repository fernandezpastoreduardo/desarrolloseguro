import { HOSTNAME_PERCENT_ENCODING_MESSAGE, HOSTNAME_RESERVED_SUFFIX_MESSAGE } from "@desarrolloseguro/core/public-audit-hostname";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2RequestForm } from "./public-audit-v2-request-form.js";

afterEach(cleanup);
const fill = (host: string) => {
  fireEvent.change(screen.getByLabelText("Dominio a analizar"), { target: { value: host } });
};

describe("PublicAuditV2RequestForm", () => {
  it("has no authorization checkbox or consent text", () => {
    render(<PublicAuditV2RequestForm onSubmit={vi.fn()} />);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/Confirmo que puedo/u)).not.toBeInTheDocument();
  });

  it("submits directly with the button, without asking for any confirmation", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: "x" });
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    fill("example.org");
    fireEvent.click(screen.getByRole("button", { name: "Auditar" }));
    expect(onSubmit).toHaveBeenCalledWith("example.org");
  });

  it("submits directly when Enter is pressed in the domain field", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: "x" });
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    fill("example.org");
    fireEvent.submit(screen.getByLabelText("Dominio a analizar").closest("form")!);
    expect(onSubmit).toHaveBeenCalledWith("example.org");
  });

  it("submits the trimmed hostname, disables the button meanwhile and clears the field on success", async () => {
    let resolve: (value: { ok: true; href: string }) => void = () => undefined;
    const onSubmit = vi.fn(() => new Promise<{ ok: true; href: string }>((r) => { resolve = r; }));
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    fill("  example.org ");
    fireEvent.click(screen.getByRole("button", { name: "Auditar" }));
    expect(onSubmit).toHaveBeenCalledWith("example.org");
    expect(screen.getByRole("button", { name: "Solicitando…" })).toBeDisabled();
    resolve({ ok: true, href: "/app/v2/" });
    await waitFor(() => expect(screen.getByLabelText("Dominio a analizar")).toHaveValue(""));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reduces a pasted web address to its domain before requesting", () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: "x" });
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    fill("  HTTPS://WWW.Example.org:443/a/b?q=1#f ");
    fireEvent.submit(screen.getByLabelText("Dominio a analizar").closest("form")!);
    expect(onSubmit).toHaveBeenCalledWith("www.example.org");
  });

  it("shows the failure message, keeps the input and marks it invalid for assistive tech", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: "Escribe un dominio público válido." });
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    fill("nope.example.org");
    fireEvent.click(screen.getByRole("button", { name: "Auditar" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Escribe un dominio público válido.");
    const input = screen.getByLabelText("Dominio a analizar");
    expect(input).toHaveValue("nope.example.org");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")?.split(" ")).toContain(alert.id);
  });

  it("says next to the button what is going to happen, without asking to confirm it", () => {
    render(<PublicAuditV2RequestForm onSubmit={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Auditar" });
    const phrase = "Al pulsar «Auditar», visitaremos la web como lo haría cualquier persona y prepararemos un informe.";
    expect(button).toHaveAccessibleDescription(phrase);
    expect(button.nextElementSibling).toHaveTextContent(phrase);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("has no example placeholder and no hint about the scheme", () => {
    render(<PublicAuditV2RequestForm onSubmit={vi.fn()} secondaryAction={<a href="/app/v2/?view=history">Consultar informes anteriores</a>} />);
    const input = screen.getByLabelText("Dominio a analizar");
    expect(input).not.toHaveAttribute("placeholder");
    expect(input).not.toHaveAccessibleDescription();
    expect(screen.queryByText(/sin https/u)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Consultar informes anteriores" })).toBeInTheDocument();
  });

  it.each([
    ["   ", "Escribe un dominio."],
    ["persona@example.org", "No escribas correos ni usuarios: solo la dirección de la web."],
    ["exa mple.org", "La dirección no puede llevar espacios."],
    ["http://127.0.0.1/admin", "Una dirección IP no vale. Escribe el nombre de la web."],
    ["[::1]", "Una dirección IP no vale. Escribe el nombre de la web."],
    ["miweb", "Al dominio le falta la terminación, lo que va después del punto."],
    ["ftp://example.org", "Eso no parece la dirección de una web. Revisa que esté bien escrita."],
    ["localhost:3000", HOSTNAME_RESERVED_SUFFIX_MESSAGE],
    ["ex%41mple.org", HOSTNAME_PERCENT_ENCODING_MESSAGE],
  ])("explains «%s» next to the field and sends nothing", (entry, message) => {
    const onSubmit = vi.fn();
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    fill(entry);
    fireEvent.click(screen.getByRole("button", { name: "Auditar" }));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(message);
    const input = screen.getByLabelText("Dominio a analizar");
    expect(input.nextElementSibling).toBe(alert);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")).toBe(alert.id);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
