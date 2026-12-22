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

  it("el anillo es decorativo: aria-hidden y sin texto ni número", () => {
    const { container } = render(<DimensionSummaryBlock />);
    const rings = container.querySelectorAll("svg");
    expect(rings).toHaveLength(6);
    for (const ring of rings) {
      expect(ring).toHaveAttribute("aria-hidden", "true");
      expect(ring.querySelector("text")).toBeNull();
      expect(ring.querySelector("title")).toBeNull();
    }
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
});
