import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicReport } from "./public-scan-contract.js";
import { BetaEvaluationCharts } from "./beta-evaluation-charts.js";

type Criterion = PublicReport["ethicsAssessment"]["criteria"][number];

const criteria = (statuses: Criterion["status"][]): Criterion[] => statuses.map((status, index) => ({
  id: `criterion-${index}`,
  label: `Criterio ${index}`,
  status,
  weight: 1,
  reason: null,
  evidence: {},
}));

describe("BetaEvaluationCharts", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("keeps the current summary, totals and accessible percentages for every status", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<BetaEvaluationCharts criteria={criteria(["pass", "pass", "fail", "unknown"])} />);

    expect(screen.getByRole("heading", { name: "Niveles de evaluación" })).toBeVisible();
    expect(screen.getByText("2 superadas · 1 incumplimientos detectados · 1 sin resultado. Un incumplimiento detectado significa que la comprobación se ejecutó y falló; sin resultado significa que no pudo completarse.")).toBeVisible();
    expect(screen.getByRole("img", { name: "Superadas: 2 de 4 criterios (50%)" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Incumplimientos detectados: 1 de 4 criterios (25%)" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Sin resultado: 1 de 4 criterios (25%)" })).toBeVisible();
    expect(screen.getAllByText("2 de 4 criterios")).toHaveLength(1);
    await waitFor(() => {
      expect(document.querySelectorAll('.ds-portal__beta-chart[data-visible="true"]')).toHaveLength(3);
    });
  });

  it("keeps zero totals and zero percentages when no criteria are supplied", () => {
    render(<BetaEvaluationCharts criteria={[]} />);

    expect(screen.getByText("0 superadas · 0 incumplimientos detectados · 0 sin resultado. Un incumplimiento detectado significa que la comprobación se ejecutó y falló; sin resultado significa que no pudo completarse.")).toBeVisible();
    expect(screen.getByRole("img", { name: "Superadas: 0 de 0 criterios (0%)" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Incumplimientos detectados: 0 de 0 criterios (0%)" })).toBeVisible();
    expect(screen.getByRole("img", { name: "Sin resultado: 0 de 0 criterios (0%)" })).toBeVisible();
  });
});
