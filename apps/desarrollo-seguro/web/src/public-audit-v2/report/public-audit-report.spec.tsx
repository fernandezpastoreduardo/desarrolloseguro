import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SCORE_V3_COPY } from "../copy/score-v3-copy.js";
import { PublicAuditReportView } from "./public-audit-report.js";
import { getScoreReasonLabel } from "./public-audit-report-score-reason.js";
import { ReportFindings } from "../test-support/report-findings.js";
import { getCauseLabel } from "./public-audit-report-copy.js";
import { publicAuditReportFixture, publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";
import { showReportView } from "../test-support/report-view-url.js";

describe("PublicAuditReportView", () => {
  afterEach(() => { cleanup(); showReportView("summary"); });
  it("renders a complete report with score, timeline, consent, flows, sources, coverage and limits", () => {
    render(<PublicAuditReportView report={publicAuditReportFixture()} />);

    expect(screen.getByRole("main", { name: "Informe público de auditoría" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /example\.org/u })).toBeInTheDocument();
    expect(screen.getByLabelText("Evaluación global: 92 de 100")).toBeInTheDocument();
    expect(screen.getByText(/No es una certificación ni un sello/u)).toBeInTheDocument();
    expect(screen.getByText(/Intervalo observado: 10 dic 2026, 11:58 – 10 dic 2026, 12:00 UTC/u)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Cronología de la auditoría" }).children).toHaveLength(7);
    expect(screen.getByText("Redirección observada: example.org → www.example.org (HTTP 301)")).toBeInTheDocument();
    expect(screen.getByText("Otros hechos acreditados (1)")).toBeInTheDocument();
    expect(screen.getByText("Cómo se formó la nota")).toBeInTheDocument();
    expect(screen.getAllByText("Actividad analítica antes de la elección").length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "De dónde sale lo que ves" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /enlace externo/u }))
      .toHaveAttribute("href", "https://desarrolloseguro.org/metodologia.html");
    expect(screen.getByRole("link", { name: /enlace externo/u })).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("heading", { name: "Qué pudimos comprobar y qué no" })).toBeInTheDocument();
    expect(screen.getByText(/No se realizaron envíos reales\./u)).toBeInTheDocument();
    cleanup();

    showReportView("cookies");
    render(<PublicAuditReportView report={publicAuditReportFixture()} />);
    expect(screen.getByRole("heading", { level: 1, name: "Cookies y aviso" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Qué pasó antes y después de elegir" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "1. Antes de elegir" }).closest("li")).toHaveTextContent("Medido");
    expect(screen.getByRole("link", { name: "‹ example.org" })).toBeInTheDocument();
    cleanup();

    showReportView("conexiones");
    render(<PublicAuditReportView report={publicAuditReportFixture()} />);
    expect(within(screen.getByRole("region", { name: "Datos y destinatarios" })).getAllByText("analytics.example.net").length).toBeGreaterThan(0);
    showReportView("summary");
  });

  it("never renders a score for an incomplete report with an essential gap", () => {
    const mode = "incomplete" as const;
    render(<PublicAuditReportView report={publicAuditReportFixture(mode)} />);
    expect(screen.getByText("Nota no disponible con la evidencia actual")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/No se pudo completar esta comprobación/u);
    expect(screen.getByRole("status")).toHaveTextContent(/Fallo de saneamiento de evidencia/u);
    expect(screen.queryByText(/\d+ de 100/u)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Evaluación global: \d+ de 100/u)).not.toBeInTheDocument();
  });

  it("uses the score reason without claiming incomplete coverage when coverage is complete", () => {
    expect(getScoreReasonLabel("assessment_incomplete", "complete"))
      .toBe("La evaluación quedó incompleta y no permite fundamentar una cifra.");
    expect(getScoreReasonLabel("essential_observation_incomplete", "failed"))
      .toContain("Fallaron observaciones esenciales");
  });

  it("cites attribution sources as plain text, without anchors, and without exposing evidence payloads", () => {
    showReportView("conexiones");
    render(<PublicAuditReportView report={publicAuditReportFixture()} />);

    expect(screen.getByText("Fuente: Registro de observación de red")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Fuente para atribución/u })).not.toBeInTheDocument();
    expect(screen.queryByText(/cookie=|payload=/u)).not.toBeInTheDocument();
  });

  it("rejects adversarial DTO data without rendering it", () => {
    const adversarial = { ...publicAuditReportFixture(), rawPayload: "cookie=secret" };
    render(<PublicAuditReportView report={adversarial} />);
    expect(screen.getByRole("alert")).toHaveTextContent("No se puede mostrar este informe");
    expect(screen.queryByText("cookie=secret")).not.toBeInTheDocument();
  });

  it("exposes semantic labels without an own section navigation", () => {
    render(<PublicAuditReportView report={publicAuditReportFixture()} />);
    expect(screen.getByRole("navigation", { name: "Ver con detalle" }).querySelector("a[href^='#']")).toBeNull();
    expect(screen.getByRole("list", { name: "Cronología de la auditoría" }).children).toHaveLength(7);
    expect(screen.getByRole("heading", { name: "Qué pudimos comprobar y qué no" })).toBeInTheDocument();
  });

  it("renders V2 deterministic measurements, caps and nullable final host without a V1 cast", () => {
    render(<PublicAuditReportView report={publicAuditReportV2Fixture("grave-cap")} />);

    expect(screen.getByRole("heading", { level: 1, name: /example\.org/u })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Navegaciones observadas" })).toBeInTheDocument();
    expect(screen.getAllByText(/Documento solicitado: example\.org \(HTTPS\)/u)).toHaveLength(2);
    expect(screen.getAllByText(/example\.org \(HTTPS\) → www\.example\.org \(HTTPS\)/u)).toHaveLength(2);
    expect(screen.getAllByText(/rama de rechazo · Antes de elegir · carga inicial/u)).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "Seguridad de la conexión" })).toBeInTheDocument();
    expect(screen.getAllByText(/Que el nombre de la web se localiza \(DNS\)/u)).not.toHaveLength(0);
    expect(screen.getByText(/Host observado: example\.org; estado DNS: resuelto/u)).toBeInTheDocument();
    expect(screen.getByText(/Severidad del informe \(criterio interno\) grave: máximo 50\/100/u)).toBeInTheDocument();
  });

  it("E6: shows a report saved before the new flags as before, without the consent-stage block or V3 provisional note, and with no console output", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const legacy = publicAuditReportV2Fixture("complete");
      expect(legacy).not.toHaveProperty("consentStage");
      expect(legacy).not.toHaveProperty("scoreV3");
      const { container } = render(<PublicAuditReportView report={legacy} />);

      expect(container.querySelector(".ds-audit-report__invalid")).toBeNull();
      expect(container.querySelector(".ds-consent-stage")).toBeNull();
      expect(container.querySelector(".ds-verdict")).not.toBeNull();
      expect(screen.getByRole("heading", { level: 1, name: /example\.org/u })).toBeInTheDocument();
      expect(screen.queryByText(SCORE_V3_COPY.provisionalShort)).toBeNull();
      expect(consoleError).not.toHaveBeenCalled();
      expect(consoleWarn).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
      consoleWarn.mockRestore();
    }
  });

  it("shows a critical score cap of 39 without implying certification", () => {
    render(<PublicAuditReportView report={publicAuditReportV2Fixture("critical-cap")} />);
    expect(screen.getByLabelText("Evaluación global: 39 de 100")).toBeInTheDocument();
    expect(screen.getByText(/Severidad del informe \(criterio interno\) crítica: máximo 39\/100/u)).toBeInTheDocument();
    expect(screen.getByText(/No es una certificación ni un sello/u)).toBeInTheDocument();
  });

  it("shows Luna interpretations as referenced leads without changing the score", () => {
    const report = publicAuditReportV2Fixture();
    report.modelAdvisories = [{
      advisoryRef: "123e4567-e89b-42d3-a456-426614174206",
      category: "tracking_after_rejection",
      summaryCode: "external_request_after_rejection",
      evidenceRefs: ["123e4567-e89b-42d3-a456-426614174202"],
      sourceRefs: ["auditor-measurement"],
    }];
    showReportView("conexiones");
    render(<PublicAuditReportView report={report} />);

    const hints = within(screen.getByRole("region", { name: "Pendiente de confirmar y pistas de revisión" }));
    expect(hints.getByRole("heading", { level: 3, name: "Solicitud de red tras el rechazo" })).toBeInTheDocument();
    expect(hints.getByText(/Esta pista no acredita seguimiento ni una infracción/u)).toBeInTheDocument();
    expect(hints.getByText("Pista de revisión")).toBeInTheDocument();
    // Las fuentes se citan como texto, sin ancla (D-UI-4).
    expect(hints.queryByRole("link")).not.toBeInTheDocument();
    expect(hints.getByText(/Fuentes:/u).closest("p")).toHaveTextContent("Registro de observación de red");
    cleanup();

    showReportView("summary");
    render(<PublicAuditReportView report={report} />);
    expect(screen.getByLabelText("Evaluación global: 92 de 100")).toBeInTheDocument();
  });

  it("does not render a number for not_evaluable and names an unknown final destination accurately", () => {
    const report = publicAuditReportV2Fixture("unknown-destination");
    render(<PublicAuditReportView report={report} />);
    expect(screen.getByText("Nota no disponible con la evidencia actual")).toBeInTheDocument();
    expect(screen.getByText(/No se pudo determinar el destino final/u)).toBeInTheDocument();
    expect(screen.queryByText(/\d+ de 100/u)).not.toBeInTheDocument();
    expect(screen.queryByText("Destino final observado: example.org")).not.toBeInTheDocument();
  });
});

describe("technical TLS certificate finding", () => {
  afterEach(cleanup);
  it("presents an accredited technical certificate finding without legal wording", () => {
    const report = structuredClone(publicAuditReportV2Fixture("grave-cap"));
    const finding = report.findings[0] as Record<string, unknown>;
    Object.assign(finding, { findingCode: "tls_certificate_expired", classification: "technical", legalBasisRefs: [], severity: "grave" });
    render(<ReportFindings report={report} />);
    expect(screen.getByRole("heading", { level: 3, name: /certificado/iu })).not.toHaveTextContent(/Incumplimiento legal/u);
    expect(screen.getByText("Grave")).toBeInTheDocument();
  });
});

describe("cause labels in the public report", () => {
  afterEach(cleanup);

  it.each([
    ["capture_observation_incomplete", "La observación de esta etapa no se completó: hay pasos que todavía no se han podido observar."],
    ["capture_timeout", "La página no cargó dentro del tiempo disponible."],
    ["capture_protocol_failed", "El navegador de captura no pudo abrir o recorrer la página."],
    ["capture_budget_exceeded", "La observación superó los límites de peticiones o de tamaño y se detuvo."],
    ["assessment_incomplete", "La evaluación no pudo completarse con la evidencia disponible."],
  ])("maps %s to its agreed text", (code, text) => {
    expect(getCauseLabel(code)).toBe(text);
  });

  it("keeps the generic text for an unknown cause code", () => {
    expect(getCauseLabel("unknown_future_code")).toBe("Causa técnica registrada.");
    expect(getCauseLabel(null)).toBe("");
  });

  it("explains capture_observation_incomplete in the timeline and in unobserved observations of a V2 report", () => {
    const report = structuredClone(publicAuditReportV2Fixture("incomplete")) as unknown as {
      timeline: Array<{ stage: string; causeCode?: string }>;
      coverage: { unobserved: Array<{ causeCode: string }> };
    };
    const captureStage = report.timeline.find((stage) => stage.stage === "capture");
    expect(captureStage).toBeDefined();
    captureStage!.causeCode = "capture_observation_incomplete";
    report.coverage.unobserved = report.coverage.unobserved.map((item) => ({ ...item, causeCode: "capture_observation_incomplete" }));

    render(<PublicAuditReportView report={report as never} />);

    const timeline = screen.getByRole("list", { name: "Cronología de la auditoría" });
    expect(within(timeline).getByText(getCauseLabel("capture_observation_incomplete"))).toBeInTheDocument();
    const unobservedHeading = screen.getByRole("heading", { name: "No medido o incompleto" });
    const unobservedBlock = unobservedHeading.parentElement;
    expect(unobservedBlock).toHaveTextContent(getCauseLabel("capture_observation_incomplete"));
  });
});
