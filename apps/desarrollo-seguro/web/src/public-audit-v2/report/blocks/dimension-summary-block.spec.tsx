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
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";

const EXPECTED_NAMES = ["Privacidad", "Cumplimiento legal", "Rendimiento", "Accesibilidad", "Seguridad", "Transparencia"];
const normalized = (element: Element) => (element.textContent ?? "").replace(/\s+/gu, " ").trim();

describe("resumen «Notas por partes»", () => {
  afterEach(cleanup);

  it("lista las seis dimensiones en el orden decidido", () => {
    expect(DIMENSION_SUMMARY_ITEMS.map((item) => item.name)).toEqual(EXPECTED_NAMES);
    render(<DimensionSummaryBlock />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(6);
    expect(items.map((item) => item.querySelector(".ds-dimension-summary__name")?.textContent)).toEqual(EXPECTED_NAMES);
  });

  it("Seguridad y Transparencia muestran «Previsto»; el resto, «Próximamente», y se leen «X: estado»", () => {
    render(<DimensionSummaryBlock />);
    const expectedStates = ["próximamente", "próximamente", "próximamente", "próximamente", "previsto", "previsto"];
    for (const [index, item] of within(screen.getByRole("list")).getAllByRole("listitem").entries()) {
      const visible = expectedStates[index] === "previsto" ? "Previsto" : "Próximamente";
      expect(item.querySelector(".ds-dimension-summary__state")?.textContent).toBe(visible);
      expect(normalized(item).toLowerCase()).toBe(`${EXPECTED_NAMES[index]}: ${expectedStates[index]}`.toLowerCase());
    }
  });

  it("sin cifras publicadas no hay barras ni grupos", () => {
    const { container } = render(<DimensionSummaryBlock />);
    expect(container.querySelectorAll("svg")).toHaveLength(0);
    expect(screen.queryByRole("heading", { level: 4 })).toBeNull();
  });

  it("título, subtítulo y frase literales del dictamen #15, sin ningún número ni estado reservado", () => {
    const { container } = render(<DimensionSummaryBlock />);
    expect(screen.getByRole("heading", { level: 3, name: "Notas por partes" })).toBeInTheDocument();
    expect(screen.getByText("Dimensiones previstas para futuras versiones de la evaluación.")).toBeInTheDocument();
    expect(screen.getByText("Todavía no calculamos puntuaciones independientes por dimensión. La nota actual se basa únicamente en las comprobaciones disponibles.")).toBeInTheDocument();
    expect(container.textContent ?? "").not.toContain("Aún no calculamos estas partes por separado");
    expect(container.textContent ?? "").not.toMatch(/\d/u);
    const text = container.textContent ?? "";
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
    expect(within(summary as HTMLElement).getAllByRole("listitem")).toHaveLength(6);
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

    it("pinta privacidad y legal con cifra y barra; rendimiento sin cifra; accesibilidad y transparencia, aparte", () => {
      const { container } = render(<PublicAuditReportView report={reportWithScoreV3({ score: 70, dimensions: DIMENSIONS })} />);
      const summary = container.querySelector(".ds-dimension-summary") as HTMLElement;
      const row = (key: string) => summary.querySelector(`[data-dimension="${key}"]`)!;
      expect(normalized(row("privacy"))).toContain("Privacidad: 85 de 100");
      expect(normalized(row("legal-compliance"))).toBe("Cumplimiento legal: 40 de 100");
      expect(row("legal-compliance").querySelector(".ds-dimension-summary__meter")).toHaveAttribute("aria-hidden", "true");
      expect(row("performance").querySelector("svg")).toBeNull();
      const rest = within(summary).getByRole("list", { name: "Aún no puntúan: no cambian la nota" });
      expect([...rest.querySelectorAll("li")].map((item) => item.getAttribute("data-dimension"))).toEqual(["accessibility", "security", "transparency"]);
      const states = [...summary.querySelectorAll(".ds-dimension-summary__state")].map((node) => node.textContent);
      // Accesibilidad sin mediciones en el informe conserva su estado estático «Próximamente» (ACC1, H1).
      expect(states).toEqual(["No evaluada", "Próximamente", "Previsto", "Previsto"]);
      expect(summary.textContent).toContain(DIMENSION_SUMMARY_COPY.published.sentence);
      expect(summary.textContent).not.toContain(DIMENSION_SUMMARY_COPY.sentence);
      expect(summary.querySelectorAll("li")).toHaveLength(6);
    });

    it("«No aplica» no se pinta como cero ni como anillo con nota", () => {
      const { container } = render(<PublicAuditReportView report={reportWithScoreV3({
        score: 90,
        dimensions: { privacy: { status: "scored", score: 90 }, legal: { status: "not_applicable" }, performance: { status: "not_applicable" } },
      })} />);
      const legal = container.querySelector('[data-dimension="legal-compliance"]') as HTMLElement;
      expect(normalized(legal)).toBe("Cumplimiento legal: No aplica");
      expect(legal.querySelector("svg")).toBeNull();
      expect(legal.textContent).not.toMatch(/\d/u);
    });

    it("sin dimensiones ni mediciones en el informe, todas las partes conservan su estado estático; accesibilidad, «Próximamente» (ACC1, H1)", () => {
      const { container } = render(<PublicAuditReportView report={reportWithScoreV3({ score: 70 })} />);
      const summary = container.querySelector(".ds-dimension-summary") as HTMLElement;
      expect(summary.querySelectorAll("[data-state]")).toHaveLength(0);
      const accessibility = summary.querySelector('[data-dimension="accessibility"]') as HTMLElement;
      expect(accessibility.querySelector(".ds-dimension-summary__state")?.textContent).toBe("Próximamente");
      expect(summary.textContent).not.toMatch(/\d/u);
    });

    it("con la cifra global oculta por el aviso provisional no se muestra ninguna nota por parte", () => {
      const model = selectVerdict(parsePublicAuditReportResponse(reportWithScoreV3({ score: 70, dimensions: DIMENSIONS })));
      expect(model.dimensions).toEqual(DIMENSIONS);
      expect(selectVerdict(parsePublicAuditReportResponse(publicAuditReportFixture())).dimensions).toBeNull();
    });

    it("el vocabulario publicado sigue en verde con notas", () => {
      const { container } = render(<DimensionSummaryBlock dimensions={DIMENSIONS} />);
      expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
    });
  });
});
