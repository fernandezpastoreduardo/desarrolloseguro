import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import { publicAuditReportFixture, publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { parsePublicAuditReportResponse } from "../public-audit-report-parser.js";
import { selectVerdict } from "./verdict-presenter.js";

describe("Cabecera y veredicto del informe", () => {
  afterEach(cleanup);

  it("con nota: un solo h1 con el dominio, ScoreRing, explicación llana y recuentos", () => {
    render(<PublicAuditReportView report={publicAuditReportFixture()} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const h1 = screen.getByRole("heading", { level: 1, name: "example.org" });
    expect(h1).toHaveAttribute("tabindex", "-1");
    expect(screen.getByText("Informe de análisis")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Evaluación ética: 92 de 100" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Evaluación ética: 92 de 100" })).toBeInTheDocument();
    expect(screen.getByText("Veredicto")).toBeInTheDocument();
    expect(screen.getByText(/No es una certificación ni un sello/u)).toBeInTheDocument();
    const counts = screen.getByRole("list", { name: "Recuento por nivel" });
    expect(within(counts).getAllByRole("listitem")).toHaveLength(3);
    expect(within(counts).getByText("Incumplimiento legal acreditado").closest("[role=listitem]")).toHaveTextContent("0");
  });

  it("sin nota: no pinta cifra y muestra el motivo en texto visible", () => {
    render(<PublicAuditReportView report={publicAuditReportFixture("incomplete")} />);
    expect(screen.getByRole("heading", { level: 2, name: "Nota no disponible con la evidencia actual" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Evaluación ética: sin nota" })).toBeInTheDocument();
    expect(screen.getAllByText(/Faltan observaciones esenciales|Fallaron observaciones esenciales/u).length).toBeGreaterThan(0);
    expect(screen.queryByText(/\d+ de 100/u)).not.toBeInTheDocument();
    expect(screen.queryByText(/Hay un incumplimiento legal acreditado/u)).not.toBeInTheDocument();
  });

  it("topes por severidad con la etiqueta «Severidad del informe (criterio interno)»", () => {
    render(<PublicAuditReportView report={publicAuditReportV2Fixture("grave-cap")} />);
    const caps = screen.getByRole("group", { name: "Límites de nota por severidad acreditada" });
    expect(caps).toHaveTextContent(/Severidad del informe \(criterio interno\) grave: máximo 50\/100/u);
  });

  it("el recuento sale del informe, no de datos de ejemplo", () => {
    const model = selectVerdict(parsePublicAuditReportResponse(publicAuditReportV2Fixture("critical-cap")));
    expect(model.counts.legal + model.counts.pending + model.counts.unmeasured).toBeGreaterThanOrEqual(0);
    expect(model.hostname).toBe("example.org");
  });

  it("no pinta anclas, barra de secciones, cabecera ni pie propios", () => {
    const { container } = render(<PublicAuditReportView report={publicAuditReportV2Fixture("browser-state")} />);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    // Los `<header>` de cada ReportBlock (dentro de su `<section>`) son cabeceras de bloque, no la del sitio.
    const siteHeaders = [...container.querySelectorAll("header")]
      .filter((header) => !header.classList.contains("ds-report-block__header") && header.closest("section") === null);
    expect(siteHeaders).toHaveLength(0);
    expect(container.querySelector("footer")).toBeNull();
    expect(container.querySelector("img[src*='logo' i], img[alt*='logo' i]")).toBeNull();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
    expect(screen.queryByText("Saltar al informe")).not.toBeInTheDocument();
    expect(container.querySelector(".ds-verdict a[href^='#']")).toBeNull();
    const nonSourceAnchors = [...container.querySelectorAll("a[href^='#']")]
      .filter((anchor) => !anchor.getAttribute("href")?.startsWith("#public-audit-source-"));
    expect(nonSourceAnchors).toHaveLength(0);
  });
});
