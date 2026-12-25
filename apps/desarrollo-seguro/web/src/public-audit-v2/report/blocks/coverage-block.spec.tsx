import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { findVocabularyViolations } from "../../test-support/published-vocabulary.js";
import { parsePublicAuditReportResponse } from "../public-audit-report-parser.js";
import { publicAuditReportFixture, publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { CoverageBlock } from "./coverage-block.js";
import { selectCoverage } from "./coverage-model.js";

const renderCoverage = (report: unknown) => {
  const parsed = parsePublicAuditReportResponse(report);
  return render(<CoverageBlock model={selectCoverage(parsed)} />);
};

describe("bloque de cobertura", () => {
  afterEach(cleanup);

  it("informe completo: todo medido, nada pendiente y límites literales", () => {
    const { container } = renderCoverage(publicAuditReportFixture());
    expect(screen.getByRole("heading", { level: 2, name: "Qué pudimos comprobar y qué no" })).toBeInTheDocument();
    const measured = screen.getByRole("heading", { name: "Medido" }).parentElement!;
    expect(within(measured).getAllByRole("listitem")).toHaveLength(7);
    expect(screen.queryByRole("heading", { name: "No medido o incompleto" })).toBeNull();
    expect(screen.getByText("Ninguna fase quedó a medias: todas se completaron.")).toBeInTheDocument();
    expect(screen.getByText(/No se realizaron envíos reales\./u)).toBeInTheDocument();
    expect(screen.getByText("Esta evaluación describe únicamente las observaciones, fases y límites incluidos aquí. No es una certificación ni una garantía de seguridad completa."))
      .toBeInTheDocument();
    expect(container.querySelector("a[href^='#']")).toBeNull();
    expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
  });

  it("informe incompleto: lo no medido lleva su causa y su estado", () => {
    const { container } = renderCoverage(publicAuditReportFixture("incomplete"));
    const gaps = screen.getByRole("heading", { name: "No medido o incompleto" }).parentElement!;
    expect(within(gaps).getByText("Captura de observaciones: Incompleta")).toBeInTheDocument();
    expect(gaps).toHaveTextContent("Control DS-PRIV-01");
    expect(screen.getByText(/Faltan observaciones esenciales/u)).toBeInTheDocument();
    expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
  });

  it("informe V2 con tope: el modelo no inventa datos", () => {
    const model = selectCoverage(parsePublicAuditReportResponse(publicAuditReportV2Fixture("incomplete")));
    expect(model.state).toBe("incomplete");
    expect(model.gaps.length).toBeGreaterThan(0);
  });
});
