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
    fireEvent.click(screen.getByRole("button", { name: "Solicitar análisis" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Solicitar análisis" }));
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
    // Las mayúsculas las canonicaliza la política al pedir el análisis.
    expect(onSubmit).toHaveBeenCalledWith("WWW.Example.org");
  });

  it("shows the failure message, keeps the input and marks it invalid for assistive tech", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: "Escribe un dominio público válido." });
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    fill("nope");
    fireEvent.click(screen.getByRole("button", { name: "Solicitar análisis" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Escribe un dominio público válido.");
    const input = screen.getByLabelText("Dominio a analizar");
    expect(input).toHaveValue("nope");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")?.split(" ")).toContain(alert.id);
  });

  it("shows the domain hint and renders the secondary action", () => {
    render(<PublicAuditV2RequestForm onSubmit={vi.fn()} secondaryAction={<a href="/app/v2/?view=history">Consultar informes anteriores</a>} />);
    expect(screen.getByLabelText("Dominio a analizar")).toHaveAccessibleDescription("Escribe solo el dominio, sin https://.");
    expect(screen.getByRole("link", { name: "Consultar informes anteriores" })).toBeInTheDocument();
  });
});
