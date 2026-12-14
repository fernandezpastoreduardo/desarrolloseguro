import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicReport } from "./public-scan-contract.js";
import { ReportEvaluationHeader } from "./report-evaluation-header.js";

type Criterion = PublicReport["ethicsAssessment"]["criteria"][number];

const criteria: Criterion[] = ["pass", "fail", "unknown"].map((status, index) => ({
  id: `criterion-${index}`,
  label: `Criterio ${index}`,
  status: status as Criterion["status"],
  weight: 1,
  reason: null,
  evidence: {},
}));

describe("ReportEvaluationHeader", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("presents the review state and supplied counts without deriving a score", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(
      <ReportEvaluationHeader
        globalScore={null}
        globalStatus="review"
        takeaway="La evaluación continúa en revisión."
        ethicsCriteria={criteria}
      />,
    );

    expect(screen.getByRole("heading", { name: "Qué significa esta valoración" })).toBeVisible();
    expect(screen.getByText("La evaluación continúa en revisión.")).toBeVisible();
    expect(screen.getAllByLabelText("Puntuación global: en revisión")).toHaveLength(2);
    expect(screen.getByText("Valoración global")).toBeVisible();
    expect(screen.queryByText(/1 superadas · 1 incumplimientos detectados/u)).toBeNull();
    expect(screen.getByRole("img", { name: "Superadas: 1 de 3 criterios (33%)" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Incumplimientos detectados: 1 de 3 criterios (33%)" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Sin resultado: 1 de 3 criterios (33%)" })).toBeVisible();
  });

  it("presents the supplied scored value and counts", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(
      <ReportEvaluationHeader
        globalScore={84}
        globalStatus="scored"
        takeaway="El resultado conserva su texto calculado."
        ethicsCriteria={criteria}
      />,
    );

    expect(screen.getAllByLabelText("Puntuación global: 84 de 100 puntos")).toHaveLength(2);
    expect(screen.queryByText(/2 superadas · 3 incumplimientos detectados · 4 sin resultado/u)).toBeNull();
    expect(screen.getByText("El resultado conserva su texto calculado.")).toBeVisible();
  });
});
