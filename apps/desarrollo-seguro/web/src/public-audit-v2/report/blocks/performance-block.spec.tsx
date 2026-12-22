import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PERFORMANCE_APPROVED_COPY } from "../../copy/performance-copy.js";
import { PERFORMANCE_CASES, measuredPerformance } from "./performance-fixtures.js";
import { reportWithPerformance } from "./performance-report-fixture.js";
import { PerformanceBlock } from "./performance-block.js";
import { selectPerformance } from "./performance-presenter.js";

function renderCase(id: keyof typeof PERFORMANCE_CASES) {
  const model = selectPerformance(reportWithPerformance(PERFORMANCE_CASES[id]()));
  if (model === null) throw new Error("model_expected");
  return render(<PerformanceBlock model={model} />);
}

describe("PerformanceBlock", () => {
  afterEach(cleanup);

  it("con ambos perfiles medidos: título, estado Medido, frase llana, dos fichas con unidades y comparativa", () => {
    const { container } = renderCase("both");
    const region = screen.getByRole("region", { name: "Cuánto tarda en cargar" });
    expect(region).toHaveAttribute("id", "performance");
    const blockBadges = container.querySelector(".ds-report-block__badges") as HTMLElement;
    expect(within(blockBadges).getByText("Medido")).toBeInTheDocument();
    expect(within(region).getByText(/Medimos la carga de la página en un móvil y en un ordenador de prueba/u)).toBeInTheDocument();
    const mobile = within(region).getByRole("article", { name: "Móvil de prueba" });
    expect(mobile).toHaveTextContent("Primer contenido (FCP)");
    expect(mobile).toHaveTextContent("2,1s");
    expect(mobile).toHaveTextContent("310ms");
    expect(mobile).toHaveTextContent("0,08");
    expect(mobile).toHaveTextContent("1,8MB");
    expect(within(region).getByRole("article", { name: "Escritorio de prueba" })).toBeInTheDocument();
    expect(within(region).getByRole("heading", { name: "Móvil y escritorio, lado a lado" })).toBeInTheDocument();
    expect(container.querySelectorAll(".ds-performance__comparison-row")).toHaveLength(6);
  });

  it("las barras tienen alternativa textual con la cifra y el nombre del perfil, y el relleno es decorativo", () => {
    const { container } = renderCase("both");
    const row = container.querySelector('[data-metric="fcpMs"]') as HTMLElement;
    expect(row).toHaveTextContent("Móvil de prueba: 2,1 s");
    expect(row).toHaveTextContent("Escritorio de prueba: 870 ms");
    expect(row.querySelector(".ds-performance__bar-track")).toHaveAttribute("aria-hidden", "true");
  });

  it("con un solo perfil: estado Incompleto con su explicación, causa del que falta, sin comparativa", () => {
    renderCase("budget");
    const region = screen.getByRole("region", { name: "Cuánto tarda en cargar" });
    expect(within(region).getAllByText("Incompleto")).toHaveLength(1);
    expect(within(region).getByText("Comprobamos una parte; lo que falta se indica.")).toBeInTheDocument();
    const desktop = within(region).getByRole("article", { name: "Escritorio de prueba" });
    expect(within(desktop).getByText("No medido")).toBeInTheDocument();
    expect(desktop).toHaveTextContent("No pudimos comprobarlo esta vez. No cuenta ni a favor ni en contra.");
    expect(desktop).toHaveTextContent("tiempo previsto para esta etapa");
    expect(within(desktop).queryByText(/\d\s?(ms|s|MB)\b/u)).toBeNull();
    expect(within(desktop).getAllByText("Sin dato")).toHaveLength(6);
    expect(within(desktop).queryByText("—")).toBeNull();
    expect(within(region).queryByRole("heading", { name: "Móvil y escritorio, lado a lado" })).toBeNull();
  });

  it("sin ningún perfil medido: No medido y ninguna cifra en el bloque (salvo el detalle técnico cerrado)", () => {
    const { container } = renderCase("none");
    const region = screen.getByRole("region", { name: "Cuánto tarda en cargar" });
    expect(within(region).getAllByText("No medido").length).toBeGreaterThanOrEqual(3);
    expect(container.querySelectorAll(".ds-metric-tile[data-state='measured']")).toHaveLength(0);
    expect(container.querySelector(".ds-performance__comparison")).toBeNull();
    expect(within(region).getByText(/No se pudo completar la medición/u)).toBeInTheDocument();
  });

  it("la puntuación 0-100 solo aparece en el detalle técnico, cerrado por defecto, sin anillo", () => {
    const { container } = renderCase("both");
    const details = container.querySelector("details") as HTMLElement;
    expect(details).not.toHaveAttribute("open");
    expect(within(details).getByText("Detalle técnico: mediciones de rendimiento")).toBeInTheDocument();
    expect(within(details).getByText(PERFORMANCE_APPROVED_COPY.scoreLabel)).toBeInTheDocument();
    expect(within(details).getByText(PERFORMANCE_APPROVED_COPY.scoreNote)).toBeInTheDocument();
    expect(within(details).getByText(PERFORMANCE_APPROVED_COPY.rawValuesTitle)).toBeInTheDocument();
    expect(within(details).getByText(PERFORMANCE_APPROVED_COPY.unitsNote)).toBeInTheDocument();
    for (const raw of ["scan-performance-v1", "2026-12-22T10:43:11.000Z", "7c1f3a52-0b8e-4d6a-9a41-2e5d8f10b3c7", "1834221"]) {
      expect(within(details).getAllByText(raw).length).toBeGreaterThan(0);
    }
    expect(container.querySelector(".ds-score-ring")).toBeNull();
    const outside = container.cloneNode(true) as HTMLElement;
    outside.querySelector("details")?.remove();
    expect(outside.textContent).not.toMatch(/\b72\b|\b94\b|de 100|Puntuación/u);
    expect(outside.textContent).not.toContain(PERFORMANCE_APPROVED_COPY.scoreNote);
  });

  it("la puntuación técnica no reutiliza el anillo, el chip ni los estilos del veredicto de la Evaluación global", () => {
    const { container } = renderCase("both");
    const scoreRow = within(container.querySelector("details") as HTMLElement).getByText(PERFORMANCE_APPROVED_COPY.scoreLabel).closest("tr") as HTMLElement;
    expect(scoreRow.querySelector(".ds-score-ring, .ds-level-badge, .ds-state-badge, [class*='verdict']")).toBeNull();
    expect(scoreRow).toHaveTextContent("72");
    expect(scoreRow.querySelector("b")?.textContent).toBe(PERFORMANCE_APPROVED_COPY.scoreLabel);
  });

  it("muestra el texto global bajo el título, con o sin comparativa", () => {
    for (const id of ["both", "budget", "none"] as const) {
      const { container } = renderCase(id);
      expect(within(container as HTMLElement).getByText(PERFORMANCE_APPROVED_COPY.globalNote)).toBeInTheDocument();
      cleanup();
    }
  });

  it("una métrica sin valor en un perfil medido muestra «Sin dato» (nunca 0) y no tiene fila en la comparativa", () => {
    const row = measuredPerformance("mobile");
    const withNull = { ...row, metrics: { ...row.metrics, tbtMs: null } } as unknown as typeof row;
    const model = selectPerformance(reportWithPerformance([withNull, measuredPerformance("desktop")]));
    if (model === null) throw new Error("model_expected");
    const { container } = render(<PerformanceBlock model={model} />);
    const mobile = screen.getByRole("article", { name: "Móvil de prueba" });
    const tbtTile = within(mobile).getByText("Bloqueo (TBT)").closest(".ds-metric-tile") as HTMLElement;
    expect(tbtTile).toHaveTextContent("Sin dato");
    expect(tbtTile).not.toHaveTextContent(/\b0\b/u);
    expect(container.querySelector('[data-metric="tbtMs"]')).toBeNull();
    expect(container.querySelectorAll(".ds-performance__comparison-row")).toHaveLength(5);
    const details = container.querySelector("details") as HTMLElement;
    const tbtRow = within(details).getByText("Bloqueo (TBT)").closest("tr") as HTMLElement;
    expect(tbtRow).toHaveTextContent("Sin dato");
    expect(tbtRow).toHaveTextContent("0");
  });

  it("ningún nombre de campo del contrato aparece en el DOM, ni siquiera en el detalle técnico", () => {
    for (const id of ["both", "budget", "none"] as const) {
      const { container } = renderCase(id);
      expect(container.textContent).not.toMatch(
        /transferBytes|fcpMs|lcpMs|tbtMs|ttfbMs|scoringVersion|observedAt|evidenceRef|not_measured|mobile_slow|\bnull\b|\bscore\b|\bstatus\b|\bthrottling\b/u,
      );
      cleanup();
    }
  });

  it("la nota de escala y las barras solo aparecen con los dos perfiles medidos", () => {
    const both = renderCase("both").container;
    expect(within(both as HTMLElement).getByText(PERFORMANCE_APPROVED_COPY.scaleNote)).toBeInTheDocument();
    cleanup();
    const budget = renderCase("budget").container;
    expect(budget.querySelector(".ds-performance__bar")).toBeNull();
    expect(within(budget as HTMLElement).queryByText(PERFORMANCE_APPROVED_COPY.scaleNote)).toBeNull();
  });

  it("no pinta anclas ni vocabulario de cumplimiento ni calificaciones de bueno o malo", () => {
    for (const id of ["both", "budget", "none"] as const) {
      const { container } = renderCase(id);
      expect(container.querySelector("a, [href]")).toBeNull();
      expect(container.textContent).not.toMatch(/cumple|es seguro|está bien|incumpl|infracci|riesgo|sanci|bueno|malo|rápid/iu);
      cleanup();
    }
  });
});
