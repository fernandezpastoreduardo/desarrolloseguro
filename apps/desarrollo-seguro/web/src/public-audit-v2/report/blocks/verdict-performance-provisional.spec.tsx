import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { VerdictBlock } from "./verdict-block.js";
import { selectVerdict } from "./verdict-presenter.js";
import { PERFORMANCE_CASES } from "./performance-fixtures.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";

/** Dictamen n.º 30: literal exacto. */
const NOTE = "La evaluación global es provisional porque falta una medición de rendimiento correspondiente a este sitio. La nota se ha calculado únicamente con las partes disponibles.";

const report = (rows: keyof typeof PERFORMANCE_CASES, provisional: boolean) => ({
  ...reportWithScoreV3({ score: 70, provisional, methodologyVersion: "public-audit-score-v3-methodology-v2" }),
  performanceMeasurements: PERFORMANCE_CASES[rows](),
});

afterEach(cleanup);

describe("veredicto y medición de rendimiento ausente (dictamen 30)", () => {
  it("con una de las dos mediciones ausente muestra el literal y queda fuera de rankings", () => {
    const model = selectVerdict(report("budget", true));
    render(<VerdictBlock model={model} />);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(model.rankingEligible).toBe(false);
  });

  it("sin ninguna de las dos no usa el literal de «una medición», pero queda fuera de rankings", () => {
    const model = selectVerdict(report("none", true));
    render(<VerdictBlock model={model} />);
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(model.rankingEligible).toBe(false);
  });

  it("con las dos medidas y provisional por otra causa no lo muestra, y tampoco entra en rankings", () => {
    const model = selectVerdict(report("both", true));
    render(<VerdictBlock model={model} />);
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(model.rankingEligible).toBe(false);
  });

  it("un informe publicado con nota no provisional no cambia de estado", () => {
    const model = selectVerdict(report("budget", false));
    render(<VerdictBlock model={model} />);
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(model.rankingEligible).toBe(true);
  });

  it("no depende de que la API sirva la versión: basta con las dimensiones publicadas", () => {
    const served = {
      ...reportWithScoreV3({
        score: 70, provisional: true,
        dimensions: { privacy: { status: "scored", score: 85 }, legal: { status: "scored", score: 55 }, performance: { status: "not_evaluated" } },
      }),
      performanceMeasurements: PERFORMANCE_CASES.budget(),
    };
    render(<VerdictBlock model={selectVerdict(served)} />);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it("un informe anterior a la versión de metodología no muestra el literal aunque sea provisional", () => {
    const old = { ...reportWithScoreV3({ score: 70, provisional: true }), performanceMeasurements: PERFORMANCE_CASES.budget() };
    render(<VerdictBlock model={selectVerdict(old)} />);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it("la cabecera no dice «Completo» junto a «Provisional»", () => {
    render(<VerdictBlock model={selectVerdict(report("both", true))} />);
    expect(screen.getByText("Provisional")).toBeInTheDocument();
    expect(screen.queryByText("Completo")).toBeNull();
  });

  it("con nota definitiva la cabecera sigue diciendo «Completo»", () => {
    render(<VerdictBlock model={selectVerdict(report("both", false))} />);
    expect(screen.getByText("Completo")).toBeInTheDocument();
  });

  it("ya no afirma que lo no medido no suma ni resta", () => {
    render(<VerdictBlock model={selectVerdict(report("budget", true))} />);
    expect(screen.queryByText(/no suma ni resta/u)).toBeNull();
  });
});
