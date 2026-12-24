import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { ScoreBasisDetails } from "./score-basis-details.js";
import { selectScoreBasis } from "./score-basis-presenter.js";
import { TechnicalFindingsDetails } from "./technical-findings-details.js";
import { selectTechnicalFindings } from "./technical-findings-presenter.js";

describe("ScoreBasisDetails", () => {
  afterEach(cleanup);

  it("«Cómo se formó la nota» va en un plegable cerrado, en lenguaje técnico", () => {
    const { container } = render(<ScoreBasisDetails model={selectScoreBasis(publicAuditReportV2Fixture("complete"))!} />);
    const details = container.querySelector("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(screen.getByText("Cómo se formó la nota")).toBeInTheDocument();
    expect(details).toHaveTextContent(/Penalización por consecuencia/u);
  });

  it("explica la ausencia de cifra cuando la rúbrica no produjo nota", () => {
    render(<ScoreBasisDetails model={selectScoreBasis(publicAuditReportV2Fixture("incomplete"))!} />);
    expect(screen.getByText(/La rúbrica no pudo producir una cifra/u)).toBeInTheDocument();
  });
});

describe("TechnicalFindingsDetails", () => {
  afterEach(cleanup);

  it("lista los hechos acreditados no legales en un plegable cerrado y nunca con nivel legal", () => {
    const model = selectTechnicalFindings(publicAuditReportV2Fixture("complete"))!;
    const { container } = render(<TechnicalFindingsDetails model={model} />);
    expect(container.querySelector("details")).not.toHaveAttribute("open");
    expect(container.querySelector('[data-level="legal-proven"]')).toBeNull();
  });
});
