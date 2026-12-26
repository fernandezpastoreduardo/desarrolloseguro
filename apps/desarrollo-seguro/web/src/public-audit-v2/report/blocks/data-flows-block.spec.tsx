import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { DataFlowsBlock } from "./data-flows-block.js";

describe("DataFlowsBlock", () => {
  afterEach(cleanup);

  it("explains what a recipient is and states each connection and the attribution coverage", () => {
    render(<DataFlowsBlock report={publicAuditReportV2Fixture()} />);
    const section = screen.getByRole("region", { name: "Datos y destinatarios" });
    expect(section).toHaveAttribute("id", "data-flows");
    expect(within(section).getByText(/Un destinatario es el servidor/u)).toBeInTheDocument();
    expect(within(section).getByText(/No sabemos qué hizo cada empresa con ellas/u)).toBeInTheDocument();
    const checks = within(section).getByRole("list", { name: "Conexiones y destinatarios" });
    expect(within(checks).getByText(/El navegador hizo una petición a/u)).toBeInTheDocument();
    expect(within(checks).getByText(/Destinatarios identificados con fuente pública: 1 de 1/u)).toBeInTheDocument();
    expect(within(checks).getAllByText("Medido")).toHaveLength(2);
  });

  it("cites attribution sources as unlinked text and never renders an anchor", () => {
    const { container } = render(<DataFlowsBlock report={publicAuditReportV2Fixture()} />);
    expect(screen.getByText("Fuente: Registro de observación de red")).toBeInTheDocument();
    expect(container.querySelector("a")).toBeNull();
    expect(container.innerHTML).not.toContain('href="#');
  });

  it("shows an unverified destination as incomplete attribution without inventing a recipient", () => {
    const report = publicAuditReportV2Fixture();
    report.dataFlows = [...report.dataFlows, { ...report.dataFlows[0]!, destinationHostname: "otro.example.net", certainty: "possible", recipient: {} }];
    render(<DataFlowsBlock report={report} />);
    expect(screen.getByText(/identificados con fuente pública: 1 de 2/u)).toBeInTheDocument();
    expect(screen.getAllByText("Incompleto")).toHaveLength(2);
    expect(screen.getByText("Servicio, empresa y jurisdicción no verificados.")).toBeInTheDocument();
  });

  it("marks zero verified attributions as not evaluable", () => {
    const report = publicAuditReportV2Fixture();
    report.dataFlows = report.dataFlows.map((flow) => ({ ...flow, recipient: {} }));
    render(<DataFlowsBlock report={report} />);
    expect(screen.getByText(/identificados con fuente pública: 0 de 1/u)).toBeInTheDocument();
    expect(screen.getAllByText("No evaluable").length).toBeGreaterThan(0);
  });

  it("with unknown coverage and no flows says so and is not evaluable", () => {
    render(<DataFlowsBlock report={publicAuditReportV2Fixture("incomplete")} />);
    expect(screen.getByText("No hay conexiones publicables para mostrar.")).toBeInTheDocument();
    expect(screen.getByText(/No hay cobertura suficiente/u)).toBeInTheDocument();
    expect(screen.getAllByText("No evaluable").length).toBeGreaterThan(0);
  });

  it("keeps the public evidence list inside a closed technical disclosure", () => {
    const { container } = render(<DataFlowsBlock report={publicAuditReportV2Fixture()} />);
    // Dos plegables cerrados: «Dominio a dominio» y el detalle técnico.
    for (const fold of container.querySelectorAll("details")) expect(fold).not.toHaveAttribute("open");
    const details = [...container.querySelectorAll("details")].at(-1);
    expect(details).toBeDefined();
    expect(details).not.toHaveAttribute("open");
    expect(within(details as HTMLElement).getByText(/Detalle técnico: evidencia pública resumida/u)).toBeInTheDocument();
    expect(within(details as HTMLElement).getByText(/no se publican/u)).toBeInTheDocument();
  });
});
