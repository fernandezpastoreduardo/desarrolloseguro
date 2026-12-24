import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import { REPORT_STATE_COPY } from "../../copy/report-state-copy.js";
import { findVocabularyViolations } from "../../test-support/published-vocabulary.js";
import { PublicAuditReportView } from "../public-audit-report.js";
import { parsePublicAuditReportResponse } from "../public-audit-report-parser.js";
import { publicAuditReportFixture } from "../public-audit-report-test-fixture.js";
import { DimensionSummaryBlock } from "./dimension-summary-block.js";
import { DIMENSION_SUMMARY_ITEMS } from "./dimension-summary-model.js";
import { selectVerdict } from "./verdict-presenter.js";
import { PERFORMANCE_CASES } from "./performance-fixtures.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";

const EXPECTED_NAMES = ["Privacidad", "Cumplimiento legal", "Rendimiento", "Accesibilidad", "Seguridad", "Transparencia"];
const normalized = (element: Element) => (element.textContent ?? "").replace(/\s+/gu, " ").trim();

describe("resumen «Notas por partes»", () => {
  afterEach(cleanup);

  it("el catálogo conserva las seis dimensiones en el orden decidido", () => {
    expect(DIMENSION_SUMMARY_ITEMS.map((item) => item.name)).toEqual(EXPECTED_NAMES);
  });

  it("sin notas por partes solo quedan las que aún no existen, solo texto, y se leen «X: estado»", () => {
    const { container } = render(<DimensionSummaryBlock />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map(normalized)).toEqual(["Accesibilidad: Próximamente", "Seguridad: Previsto", "Transparencia: Previsto"]);
    expect(container.querySelectorAll("svg")).toHaveLength(0);
  });

  it("sin notas por partes no hay frase de cálculo ni el literal retirado del dictamen #15", () => {
    const { container } = render(<DimensionSummaryBlock />);
    expect(screen.getByRole("heading", { level: 3, name: "Notas por partes" })).toBeInTheDocument();
    expect(screen.getByText("Dimensiones previstas para futuras versiones de la evaluación.")).toBeInTheDocument();
    const text = container.textContent ?? "";
    expect(text).not.toContain("Todavía no calculamos");
    expect(text).not.toContain("Aún no calculamos");
    expect(container.querySelector(".ds-dimension-summary__sentence")).toBeNull();
    expect(text).not.toMatch(/\d/u);
    for (const reserved of ["Sin nota", "No disponible", ...Object.values(REPORT_STATE_COPY).map((state) => state.label)]) {
      expect(text).not.toContain(reserved);
    }
    expect(DIMENSION_SUMMARY_COPY.stateLabels).toEqual({ planned: "Previsto", soon: "Próximamente" });
  });

  it("el vocabulario publicado sigue en verde", () => {
    const { container } = render(<DimensionSummaryBlock />);
    expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
  });

  it("se pinta en el veredicto con nota, sin duplicarse y bajo el anillo global", () => {
    const { container } = render(<PublicAuditReportView report={publicAuditReportFixture()} />);
    expect(screen.getAllByRole("heading", { level: 3, name: "Notas por partes" })).toHaveLength(1);
    const verdict = container.querySelector(".ds-verdict")!;
    const summary = verdict.querySelector(".ds-dimension-summary")!;
    const body = verdict.querySelector(".ds-verdict__body")!;
    expect(body.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(verdict as HTMLElement).getByRole("img", { name: "Evaluación global: 92 de 100" })).toBeInTheDocument();
  });

  it("se pinta también sin nota global y sin inventar notas", () => {
    const { container } = render(<PublicAuditReportView report={publicAuditReportFixture("incomplete")} />);
    expect(screen.getByRole("img", { name: "Evaluación global: sin nota" })).toBeInTheDocument();
    const summary = container.querySelector(".ds-dimension-summary")!;
    expect(summary).not.toBeNull();
    expect(within(summary as HTMLElement).getAllByRole("listitem")).toHaveLength(3);
    expect(summary.textContent ?? "").not.toMatch(/\d/u);
  });

  it("no altera las fichas de recuento ni la cobertura del veredicto", () => {
    const report = publicAuditReportFixture();
    const model = selectVerdict(parsePublicAuditReportResponse(report));
    const { container } = render(<PublicAuditReportView report={report} />);
    const counts = screen.getByRole("list", { name: "Recuento por nivel" });
    const tiles = within(counts).getAllByRole("listitem");
    expect(tiles).toHaveLength(3);
    expect(tiles[0]).toHaveTextContent(String(model.counts.legal));
    expect(tiles[1]).toHaveTextContent(String(model.counts.pending));
    expect(tiles[2]).toHaveTextContent(String(model.counts.unmeasured));
    expect(counts.closest(".ds-dimension-summary")).toBeNull();
    expect(container.querySelector(".ds-dimension-summary .ds-metric-tile")).toBeNull();
    expect(screen.getByText("Comprobaciones sin medir")).toBeInTheDocument();
  });

  describe("con notas por parte publicadas (T5c)", () => {
    const DIMENSIONS = {
      privacy: { status: "scored", score: 85 },
      legal: { status: "scored", score: 40 },
      performance: { status: "not_evaluated" },
    } as const;

    it("pinta la nota de privacidad y legal con el anillo de nota; rendimiento sin cifra; las otras tres no cambian", () => {
      const { container } = render(<PublicAuditReportView report={reportWithScoreV3({ score: 70, provisional: true, dimensions: DIMENSIONS, methodologyVersion: "public-audit-score-v3-methodology-v2" })} />);
      const summary = container.querySelector(".ds-dimension-summary") as HTMLElement;
      expect(within(summary).getByRole("img", { name: "Privacidad: 85 de 100" })).toBeInTheDocument();
      expect(within(summary).getByRole("img", { name: "Cumplimiento legal: 40 de 100" })).toBeInTheDocument();
      expect(summary.querySelector('[data-dimension="privacy"] .ds-dimension-summary__bar rect[data-value]')).toHaveAttribute("width", "85");
      expect(summary.querySelector("circle")).toBeNull();
      expect(summary.querySelector('[data-dimension="performance"] .ds-dimension-summary__icon')).toHaveAttribute("aria-hidden", "true");
      const states = [...summary.querySelectorAll(".ds-dimension-summary__state")].map((node) => node.textContent);
      expect(states).toEqual(["No se pudo completar la medición de esta parte en este informe.", "Próximamente", "Previsto", "Previsto"]);
      expect(within(summary).getByText("Resultado de las partes que se han medido en este informe. Las demás partes no se calculan por separado en esta versión de la evaluación.")).toBeInTheDocument();
      expect(within(summary).getByText("Cada parte se calcula por separado. Una parte sin cifra no se ha medido en este informe. La evaluación global se calcula únicamente con las partes medidas y se indica como provisional cuando falta una parte que corresponde al sitio.")).toBeInTheDocument();
      expect(summary.textContent).not.toContain("Todavía no calculamos");
      expect(summary.querySelectorAll("li")).toHaveLength(6);
    });

    it.each([
      ["con una parte sin medir y nota provisional", { score: 70, provisional: true, dimensions: DIMENSIONS }],
      ["con todas las partes medidas", { score: 70, dimensions: { ...DIMENSIONS, performance: { status: "scored", score: 90 } } }],
    ])("el explicativo vigente no depende de que la API sirva la versión de metodología: %s", (_name, scoreV3) => {
      const { container } = render(<PublicAuditReportView report={reportWithScoreV3(scoreV3 as Parameters<typeof reportWithScoreV3>[0])} />);
      const summary = container.querySelector(".ds-dimension-summary") as HTMLElement;
      expect(within(summary).getByText("Cada parte se calcula por separado. Una parte sin cifra no se ha medido en este informe. La evaluación global se calcula únicamente con las partes medidas y se indica como provisional cuando falta una parte que corresponde al sitio.")).toBeInTheDocument();
    });

    it("un informe con una parte sin medir y nota no provisional (regla anterior) conserva el explicativo que tenía", () => {
      const { container } = render(<PublicAuditReportView report={reportWithScoreV3({ score: 70, dimensions: DIMENSIONS })} />);
      const summary = container.querySelector(".ds-dimension-summary") as HTMLElement;
      expect(within(summary).getByText("Cada parte se calcula por separado. Una parte sin cifra no se ha medido en este informe y no modifica la evaluación global.")).toBeInTheDocument();
      expect(summary.textContent).not.toContain("se indica como provisional");
    });

    it("«No aplica a este sitio o servicio.» no se pinta como cero ni como anillo con nota", () => {
      const { container } = render(<PublicAuditReportView report={reportWithScoreV3({
        score: 90,
        dimensions: { privacy: { status: "scored", score: 90 }, legal: { status: "not_applicable" }, performance: { status: "not_applicable" } },
      })} />);
      const legal = container.querySelector('[data-dimension="legal-compliance"]') as HTMLElement;
      expect(normalized(legal)).toBe("Cumplimiento legal: No aplica a este sitio o servicio.");
      expect(legal.querySelector("svg")).toBeNull();
      expect(legal.textContent).not.toMatch(/\d/u);
    });

    it("sin dimensiones en el informe (informe anterior o bandera apagada) no pinta las tres que sí existen", () => {
      const { container } = render(<PublicAuditReportView report={reportWithScoreV3({ score: 70 })} />);
      const summary = container.querySelector(".ds-dimension-summary") as HTMLElement;
      expect(summary.querySelector("[data-state]")).toBeNull();
      expect(summary.querySelector('[data-dimension="privacy"]')).toBeNull();
      expect(summary.textContent).not.toMatch(/\d/u);
    });

    it("con la cifra global oculta por el aviso provisional no se muestra ninguna nota por parte", () => {
      const model = selectVerdict(parsePublicAuditReportResponse(reportWithScoreV3({ score: 70, dimensions: DIMENSIONS })));
      expect(model.dimensions).toEqual(DIMENSIONS);
      expect(selectVerdict(parsePublicAuditReportResponse(publicAuditReportFixture())).dimensions).toBeNull();
    });

    it.each([
      ["not_measured_budget", ["No se obtuvo una medición completa dentro del tiempo previsto para esta etapa."]],
      ["not_measured_failed", []],
    ] as const)("rendimiento «no evaluada» por %s: solo el motivo que aporta algo", (status, causes) => {
      const base = reportWithScoreV3({ score: 70, provisional: true, dimensions: DIMENSIONS });
      const rows = (status === "not_measured_budget" ? PERFORMANCE_CASES.budget() : PERFORMANCE_CASES.failed())
        .map((row) => ({ ...row, evidenceRef: base.evidence[0]!.evidenceRef }));
      expect(rows.some((row) => row.status === status)).toBe(true);
      const { container } = render(<PublicAuditReportView report={{ ...base, performanceMeasurements: rows }} />);
      const card = container.querySelector('.ds-dimension-summary [data-dimension="performance"]')!;
      expect([...card.querySelectorAll(".ds-dimension-summary__cause")].map((node) => node.textContent)).toEqual(causes);
    });

    it("el vocabulario publicado sigue en verde con notas", () => {
      const { container } = render(<DimensionSummaryBlock dimensions={DIMENSIONS} />);
      expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
    });
  });
});
