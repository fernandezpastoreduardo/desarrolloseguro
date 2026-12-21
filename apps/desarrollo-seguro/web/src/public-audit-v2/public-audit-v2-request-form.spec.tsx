import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2RequestForm } from "./public-audit-v2-request-form.js";

afterEach(cleanup);
const fill = (host: string, authorize = true) => {
  fireEvent.change(screen.getByLabelText("Dominio a analizar"), { target: { value: host } });
  if (authorize) fireEvent.click(screen.getByRole("checkbox"));
};

describe("PublicAuditV2RequestForm", () => {
  it("requires the explicit authorization before calling the API", async () => {
    const onSubmit = vi.fn();
    render(<PublicAuditV2RequestForm onSubmit={onSubmit} />);
    fill("example.org", false);
    fireEvent.click(screen.getByRole("button", { name: "Solicitar análisis" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Confirma que puedes solicitar este análisis.");
    expect(onSubmit).not.toHaveBeenCalled();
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

  it("keeps the authorization text unchanged, shows the domain hint and renders the secondary action", () => {
    render(<PublicAuditV2RequestForm onSubmit={vi.fn()} secondaryAction={<a href="/app/v2/?view=history">Consultar informes anteriores</a>} />);
    expect(screen.getByLabelText(
      "Confirmo que puedo solicitar la observación pública de este dominio. El análisis solo mira lo que cualquier visitante puede ver y no inicia sesión ni envía formularios.",
    )).toBeInTheDocument();
    expect(screen.getByLabelText("Dominio a analizar")).toHaveAccessibleDescription("Escribe solo el dominio, sin https://.");
    expect(screen.getByRole("link", { name: "Consultar informes anteriores" })).toBeInTheDocument();
  });
});
