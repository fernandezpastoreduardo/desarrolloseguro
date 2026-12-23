import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2AdmissionApiError } from "../public-audit-v2-admission-api.js";
import type { PublicAuditV2RequestApi } from "../public-audit-v2-admission-submit.js";
import { FailureActions } from "./failure-actions.js";

const JOB = "33333333-3333-4333-8333-333333333333";
const admitted = { hostname: "example.org", jobId: JOB, state: "queued" as const };
const retryButton = () => screen.getByRole("button", { name: /Reintenta/u });
const press = () => act(async () => { fireEvent.click(retryButton()); });

function show(requestAnalysis: PublicAuditV2RequestApi["requestAnalysis"]) {
  const navigate = vi.fn();
  render(<FailureActions hostname="example.org" api={{ requestAnalysis }} navigate={navigate} />);
  return { navigate };
}

afterEach(cleanup);

describe("FailureActions", () => {
  it("ofrece reintentar, volver y el historial en ese orden, con la ayuda ligada al botón", () => {
    show(vi.fn());
    expect([...document.querySelectorAll("button, a")].map((node) => node.textContent)).toEqual(["Reintentar", "Volver", "Consultar historial"]);
    expect(screen.getByRole("link", { name: "Volver" })).toHaveAttribute("href", "/app/v2/");
    expect(screen.getByRole("link", { name: "Consultar historial" })).toHaveAttribute("href", "/app/v2/?audit-host=example.org");
    expect(retryButton()).toHaveAccessibleDescription("Empezará un análisis nuevo de example.org desde el principio.");
  });

  it("no pide nada por sí solo", () => {
    const requestAnalysis = vi.fn();
    show(requestAnalysis);
    expect(requestAnalysis).not.toHaveBeenCalled();
  });

  it("envía una sola petición aunque se pulse dos veces, conserva el foco y navega al trabajo nuevo", async () => {
    let resolve!: (value: typeof admitted) => void;
    const requestAnalysis = vi.fn(() => new Promise<typeof admitted>((done) => { resolve = done; }));
    const { navigate } = show(requestAnalysis);
    retryButton().focus();
    await press();
    await press();
    expect(requestAnalysis).toHaveBeenCalledOnce();
    expect(requestAnalysis).toHaveBeenCalledWith("example.org");
    expect(retryButton()).toHaveTextContent("Reintentando…");
    expect(retryButton()).toHaveAttribute("aria-disabled", "true");
    expect(retryButton()).not.toBeDisabled();
    expect(retryButton()).toHaveFocus();
    await act(async () => { resolve(admitted); });
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(`/app/v2/?audit-job=${JOB}&audit-host=example.org`);
    await press();
    expect(requestAnalysis).toHaveBeenCalledOnce();
  });

  it.each([
    [new PublicAuditV2AdmissionApiError("rate_limited", 429), "Has hecho demasiadas solicitudes. Espera un momento."],
    [new PublicAuditV2AdmissionApiError("capacity", 503), "Hay demasiados análisis en cola. Inténtalo de nuevo en unos minutos."],
  ])("explica un reintento no admitido y deja repetirlo (%s)", async (failure, message) => {
    const requestAnalysis = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(admitted);
    const { navigate } = show(requestAnalysis);
    await press();
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(retryButton()).toHaveTextContent("Reintentar");
    expect(retryButton()).toHaveAttribute("aria-disabled", "false");
    expect(navigate).not.toHaveBeenCalled();
    await press();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(requestAnalysis).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("libera el botón si el navegador restaura la página al volver atrás", async () => {
    show(vi.fn().mockResolvedValue(admitted));
    await press();
    expect(retryButton()).toHaveTextContent("Reintentando…");
    await act(async () => { window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })); });
    expect(retryButton()).toHaveTextContent("Reintentar");
  });
});
