import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SCORE_V3_COPY } from "./copy/score-v3-copy.js";
import { PublicAuditV2HistoryView, type HistoryViewState } from "./public-audit-v2-history-view.js";

const ID = "123e4567-e89b-42d3-a456-426614174200";
const ID2 = "123e4567-e89b-42d3-a456-426614174201";

function renderView(state: HistoryViewState, hostname = "") {
  const onSubmit = vi.fn();
  const onHostnameChange = vi.fn();
  render(<PublicAuditV2HistoryView state={state} hostname={hostname} onHostnameChange={onHostnameChange} onSubmit={onSubmit} />);
  return { onSubmit, onHostnameChange };
}

describe("PublicAuditV2HistoryView", () => {
  afterEach(cleanup);

  it("shows its own h1, the domain form and a link to the request view without any «V2» text", () => {
    const { onSubmit, onHostnameChange } = renderView({ kind: "idle" });
    expect(screen.getByRole("heading", { level: 1, name: "Consulta el historial de una web" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Solicitar un análisis nuevo" })).toHaveAttribute("href", "/app/v2/");
    expect(document.querySelector('a[href^="#"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/V2/u);
    fireEvent.change(screen.getByLabelText("Dominio"), { target: { value: "example.org" } });
    expect(onHostnameChange).toHaveBeenCalledWith("example.org");
    fireEvent.click(screen.getByRole("button", { name: "Buscar informes" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("lists reports with date, plain status and the score or the reason for having none", () => {
    renderView({
      kind: "ready",
      hostname: "example.org",
      entries: [
        { reportId: ID, hostname: "example.org", status: "complete", completedAt: "2026-12-02T17:10:00.000Z", score: 61, methodology: "current", provisionalHttpNote: false },
        { reportId: ID2, hostname: "example.org", status: "incomplete", completedAt: "2026-11-14T08:03:00.000Z", score: null, methodology: "previous", provisionalHttpNote: false },
      ],
    }, "example.org");
    const list = screen.getByRole("list", { name: "Informes de example.org" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByRole("link", { name: "Informe del 2 dic 2026, 18:10" })).toHaveAttribute(
      "href", `/app/v2/?audit-report=${ID}&audit-host=example.org`);
    expect(items[0]).toHaveTextContent("Completado");
    expect(items[0]).toHaveTextContent("Evaluación global: 61 de 100");
    expect(items[1]).toHaveTextContent("Terminado con partes sin comprobar");
    expect(items[1]).toHaveTextContent("Sin nota · no se pudo comprobar lo suficiente");
    expect(items[1]).not.toHaveTextContent(/de 100/u);
  });

  it("dictamen 25: with the provisional HTTP note and no score, the list shows the approved text and no number", () => {
    renderView({
      kind: "ready",
      hostname: "example.org",
      entries: [
        { reportId: ID, hostname: "example.org", status: "incomplete", completedAt: "2026-12-02T17:10:00.000Z", score: null, methodology: "current", provisionalHttpNote: true },
      ],
    }, "example.org");
    const items = within(screen.getByRole("list", { name: "Informes de example.org" })).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Nota provisional no disponible");
    expect(items[0]).not.toHaveTextContent(/\d+ de 100/u);
  });

  it("T6-1b: marks only scored entries from a previous methodology with the neutral chip", () => {
    renderView({
      kind: "ready",
      hostname: "example.org",
      entries: [
        { reportId: ID, hostname: "example.org", status: "complete", completedAt: "2026-12-02T17:10:00.000Z", score: 61, methodology: "current", provisionalHttpNote: false },
        { reportId: ID2, hostname: "example.org", status: "complete", completedAt: "2026-11-14T08:03:00.000Z", score: 48, methodology: "previous", provisionalHttpNote: false },
        { reportId: "123e4567-e89b-42d3-a456-426614174202", hostname: "example.org", status: "incomplete", completedAt: "2026-10-01T08:03:00.000Z", score: null, methodology: "previous", provisionalHttpNote: false },
      ],
    }, "example.org");
    const items = within(screen.getByRole("list", { name: "Informes de example.org" })).getAllByRole("listitem");
    expect(items[0]).not.toHaveTextContent(SCORE_V3_COPY.previousMethodologyLabel);
    expect(items[1]).toHaveTextContent(SCORE_V3_COPY.previousMethodologyLabel);
    expect(items[1].querySelector(".ds-report-chip--na")).not.toBeNull();
    expect(items[2]).not.toHaveTextContent(SCORE_V3_COPY.previousMethodologyLabel);
    expect(document.body.textContent).not.toContain(SCORE_V3_COPY.previousMethodologyText);
    expect(document.querySelectorAll(".ds-report-chip")).toHaveLength(1);
  });

  it("explains an empty history and links to the request view", () => {
    renderView({ kind: "ready", hostname: "nueva.example", entries: [] }, "nueva.example");
    expect(screen.getByRole("heading", { level: 2, name: "Todavía no hay informes de nueva.example" })).toBeInTheDocument();
    expect(screen.getByText("Puedes pedir el primero: tarda unos minutos y se abre solo al terminar.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Solicitar análisis" })).toHaveAttribute("href", "/app/v2/");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("announces the error without technical details", () => {
    renderView({ kind: "error", message: "No se pudo consultar el historial público." });
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo consultar el historial público.");
  });

  it("disables the button and announces the search while loading", () => {
    renderView({ kind: "loading", hostname: "example.org" }, "example.org");
    expect(screen.getByRole("button", { name: "Buscando…" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Consultando el historial de example.org…");
  });
});
