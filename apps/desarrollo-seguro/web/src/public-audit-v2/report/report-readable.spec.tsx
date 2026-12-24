import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "./public-audit-report.js";
import { publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";
import { selectTopFindings } from "./blocks/top-findings-presenter.js";
import { legalCapReportWithScoreV3 } from "./blocks/verdict-legal-cap-fixtures.js";
import { reportWithScoreV3 } from "./blocks/verdict-score-v3-fixtures.js";
import { PERFORMANCE_CASES } from "./blocks/performance-fixtures.js";

const precedes = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

function reportWithFindings(rows: ReadonlyArray<{ id: string; severity: string; classification: string; status?: string }>) {
  const base = publicAuditReportV2Fixture("complete");
  const finding = base.findings[0]!;
  return {
    ...base,
    findings: rows.map((row) => ({
      ...finding,
      findingId: row.id,
      findingCode: row.classification === "legal" ? "tracking_before_consent" : finding.findingCode,
      classification: row.classification,
      severity: row.severity,
      status: row.status ?? "accredited",
    })),
    legalConsequences: [],
  } as unknown as typeof base;
}

describe("Los hallazgos más importantes (spec de UI 6.3)", () => {
  it("ordena por severidad, después legales y después orden del informe; nunca candidatos; máximo tres", () => {
    const model = selectTopFindings(reportWithFindings([
      { id: "low", severity: "low", classification: "security" },
      { id: "candidate", severity: "critical", classification: "legal", status: "candidate" },
      { id: "grave-tech", severity: "grave", classification: "security" },
      { id: "moderate", severity: "moderate", classification: "security" },
      { id: "grave-legal", severity: "grave", classification: "legal" },
      { id: "critical", severity: "critical", classification: "security" },
    ]));
    expect(model?.items.map((item) => item.findingId)).toEqual(["critical", "grave-legal", "grave-tech"]);
  });

  it("sin hallazgos acreditados no hay sección", () => {
    expect(selectTopFindings(reportWithFindings([{ id: "c", severity: "grave", classification: "legal", status: "candidate" }]))).toBeNull();
    expect(selectTopFindings(reportWithFindings([]))).toBeNull();
  });
});

describe("Informe legible (spec de UI 6.3)", () => {
  afterEach(cleanup);

  it("arriba veredicto, partes y hallazgos; debajo el detalle", () => {
    const { container } = render(<PublicAuditReportView report={legalCapReportWithScoreV3()} />);
    const lead = container.querySelector(".ds-verdict");
    const top = screen.getByRole("region", { name: "Los hallazgos más importantes" });
    expect(precedes(lead!, top)).toBe(true);
    expect(precedes(top, container.querySelector(".ds-audit-report__columns")!)).toBe(true);
    expect(within(top).getByRole("heading", { level: 3 }).textContent).toMatch(/^Incumplimiento legal acreditado/u);
    expect(top).toHaveTextContent("Severidad del informe (criterio interno)");
    expect(top).toHaveTextContent("Certeza");
    expect(top).toHaveTextContent("Condiciones de medición:");
    expect(within(top).getByRole("button", { name: "Ver este hallazgo en el detalle" })).toBeInTheDocument();
    expect(top.querySelector("details")).toBeNull();
  });

  it("la frase de veredicto precede a la nota", () => {
    const { container } = render(<PublicAuditReportView report={reportWithScoreV3({ score: 70 })} />);
    const sentence = screen.getByText("El informe incluye hechos respaldados por la evidencia publicada.", { exact: false, selector: ".ds-verdict__lead" });
    expect(precedes(sentence, container.querySelector(".ds-verdict h2")!)).toBe(true);
  });

  it("cada parte dice su estado; «No aplica» solo si el informe lo trae", () => {
    const { container } = render(<PublicAuditReportView report={reportWithScoreV3({ score: 70, provisional: true, dimensions: { privacy: { status: "scored", score: 85 }, legal: { status: "not_applicable" }, performance: { status: "not_evaluated" } } })} />);
    const state = (key: string) => container.querySelector(`[data-dimension="${key}"] .ds-dimension-summary__status`)?.textContent ?? null;
    expect([state("privacy"), state("legal-compliance"), state("performance"), state("security")]).toEqual(["Medida", "No aplica", "No evaluada", null]);
  });

  it("el detalle se pliega con su nombre; lo obligatorio queda visible", () => {
    const report = { ...legalCapReportWithScoreV3(), performanceMeasurements: PERFORMANCE_CASES.budget().map((row) => ({ ...row, evidenceRef: legalCapReportWithScoreV3().evidence[0]!.evidenceRef })) };
    const { container } = render(<PublicAuditReportView report={report} />);
    for (const id of ["coverage", "sources", "connection-security"]) {
      const block = container.querySelector(`section#${id}`);
      if (block === null) continue;
      const fold = block.querySelector(":scope > details.ds-report-fold");
      expect(fold, id).not.toBeNull();
      expect(fold).not.toHaveAttribute("open");
      expect(fold?.querySelector("summary")?.textContent).toContain(block.querySelector("h2")!.textContent!);
      expect(block.querySelector("h2")!.closest("details")).toBeNull();
    }
    expect(container.querySelectorAll("details.ds-report-fold").length).toBeGreaterThanOrEqual(3);
    for (const id of ["legal-findings", "legal-procedure", "performance"]) {
      const block = container.querySelector(`section#${id}`);
      expect(block, id).not.toBeNull();
      expect(block!.querySelector(":scope > details.ds-report-fold"), id).toBeNull();
      expect(block!.closest("details"), id).toBeNull();
    }
  });
});
