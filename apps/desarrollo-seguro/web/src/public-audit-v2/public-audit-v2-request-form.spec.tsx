import { HOSTNAME_PERCENT_ENCODING_MESSAGE, HOSTNAME_RESERVED_SUFFIX_MESSAGE } from "@desarrolloseguro/core/public-audit-hostname";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2RequestForm } from "./public-audit-v2-request-form.js";

afterEach(cleanup);
const AUTHORIZATION = "Confirmo que soy titular del sitio o que tengo autorización para solicitar este análisis y acepto que DesarrolloSeguro realice una observación automatizada del dominio indicado.";
const authorize = () => fireEvent.click(screen.getByRole("checkbox", { name: AUTHORIZATION }));
const fill = (host: string) => {
  fireEvent.change(screen.getByLabelText("Dominio a analizar"), { target: { value: host } });
};

describe("PublicAuditV2RequestForm", () => {
  it("asks for an explicit, required, unchecked confirmation with the approved literal (dictamen 37, 5)", () => {
    render(<PublicAuditV2RequestForm onSubmit={vi.fn()} />);
    const box = screen.getByRole("checkbox", { name: AUTHORIZATION });
    expect(box).toBeRequired();
    expect(box).not.toBeChecked();
    expect(box).not.toHaveAttribute("aria-invalid");
  });

  it.each(["button", "Enter"])("sends nothing without the confirmation (%s), explains it next to the box and focuses it", (way) => {
    const onSubmit = vi.fn();
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    fill("example.org");
    if (way === "button") fireEvent.click(screen.getByRole("button", { name: "Auditar" }));
    else fireEvent.submit(screen.getByLabelText("Dominio a analizar").closest("form")!);
    expect(onSubmit).not.toHaveBeenCalled();
    const box = screen.getByRole("checkbox", { name: AUTHORIZATION });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Debes confirmar que eres titular del sitio o que tienes autorización para solicitar este análisis. El análisis no se iniciará hasta que confirmes esta autorización.");
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveAccessibleDescription("Debes confirmar que eres titular del sitio o que tienes autorización para solicitar este análisis. El análisis no se iniciará hasta que confirmes esta autorización.");
    expect(box.closest("label")!.nextElementSibling).toBe(alert);
    expect(box).toHaveFocus();
    expect(screen.getByLabelText("Dominio a analizar")).not.toHaveAttribute("aria-invalid");
    fireEvent.click(box);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(box).not.toHaveAttribute("aria-invalid");
  });

  it("shows both errors at once when the domain is not valid and the box is unchecked", () => {
    render(<PublicAuditV2RequestForm onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Auditar" }));
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual(["Escribe un dominio.", "Debes confirmar que eres titular del sitio o que tienes autorización para solicitar este análisis. El análisis no se iniciará hasta que confirmes esta autorización."]);
    expect(screen.getByLabelText("Dominio a analizar")).toHaveFocus();
  });

  it("submits with the button once the box is checked", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: "x" });
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    authorize();
    fill("example.org");
    fireEvent.click(screen.getByRole("button", { name: "Auditar" }));
    expect(onSubmit).toHaveBeenCalledWith("example.org");
  });

  it("submits when Enter is pressed in the domain field once the box is checked", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: "x" });
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    authorize();
    fill("example.org");
    fireEvent.submit(screen.getByLabelText("Dominio a analizar").closest("form")!);
    expect(onSubmit).toHaveBeenCalledWith("example.org");
  });

  it("submits the trimmed hostname, disables the button meanwhile and clears the field on success", async () => {
    let resolve: (value: { ok: true; href: string }) => void = () => undefined;
    const onSubmit = vi.fn(() => new Promise<{ ok: true; href: string }>((r) => { resolve = r; }));
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    authorize();
    fill("  example.org ");
    fireEvent.click(screen.getByRole("button", { name: "Auditar" }));
    expect(onSubmit).toHaveBeenCalledWith("example.org");
    expect(screen.getByRole("button", { name: "Solicitando…" })).toBeDisabled();
    resolve({ ok: true, href: "/app/v2/" });
    await waitFor(() => expect(screen.getByLabelText("Dominio a analizar")).toHaveValue(""));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: AUTHORIZATION })).not.toBeChecked();
  });

  it("reduces a pasted web address to its domain before requesting", () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: "x" });
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    authorize();
    fill("  HTTPS://WWW.Example.org:443/a/b?q=1#f ");
    fireEvent.submit(screen.getByLabelText("Dominio a analizar").closest("form")!);
    expect(onSubmit).toHaveBeenCalledWith("www.example.org");
  });

  it("shows the failure message, keeps the input and marks it invalid for assistive tech", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: "Escribe un dominio público válido." });
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    authorize();
    fill("nope.example.org");
    fireEvent.click(screen.getByRole("button", { name: "Auditar" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Escribe un dominio público válido.");
    const input = screen.getByLabelText("Dominio a analizar");
    expect(input).toHaveValue("nope.example.org");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")?.split(" ")).toContain(alert.id);
  });

  it("keeps the informative sentence next to the button, in addition to the box", () => {
    render(<PublicAuditV2RequestForm onSubmit={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Auditar" });
    const phrase = "Al pulsar «Auditar», visitaremos la web como lo haría cualquier persona y prepararemos un informe.";
    expect(button).toHaveAccessibleDescription(phrase);
    expect(button.nextElementSibling).toHaveTextContent(phrase);
    expect(screen.getByRole("checkbox", { name: AUTHORIZATION })).toBeInTheDocument();
  });

  it("has no example placeholder and no hint about the scheme", () => {
    render(<PublicAuditV2RequestForm onSubmit={vi.fn()} />);
    const input = screen.getByLabelText("Dominio a analizar");
    expect(input).not.toHaveAttribute("placeholder");
    expect(input).not.toHaveAccessibleDescription();
    expect(screen.queryByText(/sin https/u)).not.toBeInTheDocument();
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
    authorize();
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
