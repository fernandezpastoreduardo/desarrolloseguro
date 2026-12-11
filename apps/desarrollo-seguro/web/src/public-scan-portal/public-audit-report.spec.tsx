import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { getScoreReasonLabel, PublicAuditReportView } from "./public-audit-report.js";
import { publicAuditReportFixture } from "./public-audit-report-test-fixture.js";

describe("PublicAuditReportView", () => {
  afterEach(cleanup);
  it("renders a complete report with score, timeline, consent, flows, sources, coverage and limits", () => {
    render(<PublicAuditReportView report={publicAuditReportFixture()} />);

    expect(screen.getByRole("main", { name: "Informe público de auditoría" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /example\.org/u })).toBeInTheDocument();
    expect(screen.getByLabelText("Evaluación ética: 92 de 100")).toBeInTheDocument();
    expect(screen.getByText(/La cifra resume los perjuicios acreditados/u)).toBeInTheDocument();
    expect(screen.getByText(/Intervalo observado: 10 dic 2026, 11:58 – 10 dic 2026, 12:00 UTC/u)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Cronología de la auditoría" }).children).toHaveLength(7);
    expect(screen.getByText("Redirección observada: example.org → www.example.org (HTTP 301)")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Estados de consentimiento" })).toBeInTheDocument();
    const beforeConsent = screen.getAllByText("Antes de elegir")[0]?.closest(".ds-audit-report__consent-card");
    expect(beforeConsent).toHaveTextContent("Observado");
    expect(screen.getByRole("heading", { name: "Datos y destinatarios" })).toBeInTheDocument();
    expect(screen.getAllByText("analytics.example.net")).toHaveLength(3);
    expect(screen.getByRole("heading", { name: "Hallazgos" })).toBeInTheDocument();
    expect(screen.getAllByText("Actividad analítica antes de la elección")).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "Fuentes" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /enlace externo/u }))
      .toHaveAttribute("href", "https://desarrolloseguro.org/metodologia.html");
    expect(screen.getByRole("link", { name: /enlace externo/u })).toHaveAttribute("rel", "noreferrer");
    expect(screen.getByRole("heading", { name: "Cobertura y límites" })).toBeInTheDocument();
    expect(screen.getByText(/No se realizaron envíos reales\./u)).toBeInTheDocument();
  });

  it("never renders a score for an incomplete report with an essential gap", () => {
    const mode = "incomplete" as const;
    render(<PublicAuditReportView report={publicAuditReportFixture(mode)} />);
    expect(screen.getByText("Nota no disponible con la evidencia actual")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Fallo de saneamiento de evidencia/u);
    expect(screen.queryByText(/\d+ de 100/u)).not.toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("uses the score reason without claiming incomplete coverage when coverage is complete", () => {
    expect(getScoreReasonLabel("assessment_incomplete", "complete"))
      .toBe("La evaluación quedó incompleta y no permite fundamentar una cifra.");
    expect(getScoreReasonLabel("essential_observation_incomplete", "failed"))
      .toContain("Fallaron observaciones esenciales");
  });

  it("links attribution citations to the matching source entry without exposing evidence payloads", async () => {
    const user = userEvent.setup();
    render(<PublicAuditReportView report={publicAuditReportFixture()} />);

    const citation = screen.getByRole("link", { name: "Fuente para atribución: Registro de observación de red" });
    expect(citation).toHaveAttribute("href", "#public-audit-source-auditor-measurement");
    await user.click(citation);
    expect(window.location.hash).toBe("#public-audit-source-auditor-measurement");
    expect(screen.queryByText(/cookie=|payload=/u)).not.toBeInTheDocument();
  });

  it("rejects adversarial DTO data without rendering it", () => {
    const adversarial = { ...publicAuditReportFixture(), rawPayload: "cookie=secret" };
    render(<PublicAuditReportView report={adversarial} />);
    expect(screen.getByRole("alert")).toHaveTextContent("No se puede mostrar este informe");
    expect(screen.queryByText("cookie=secret")).not.toBeInTheDocument();
  });

  it("exposes meaningful section navigation and semantic labels", () => {
    render(<PublicAuditReportView report={publicAuditReportFixture()} />);
    const navigation = screen.getAllByRole("navigation", { name: "Secciones del informe" })[0];
    expect(navigation).toBeDefined();
    expect(within(navigation!).getByRole("link", { name: "Cronología" })).toHaveAttribute("href", "#public-audit-timeline");
    expect(screen.getByRole("list", { name: "Cronología de la auditoría" }).children).toHaveLength(7);
    expect(screen.getByRole("heading", { name: "Estados de consentimiento" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cobertura y límites" })).toBeInTheDocument();
  });
});
