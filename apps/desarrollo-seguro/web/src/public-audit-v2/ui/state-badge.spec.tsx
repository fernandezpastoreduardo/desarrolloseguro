import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { REPORT_STATE_COPY, type ReportStateId } from "../copy/report-state-copy.js";
import { StateBadge } from "./state-badge.js";

const STATES = Object.keys(REPORT_STATE_COPY) as ReportStateId[];

describe("StateBadge", () => {
  afterEach(cleanup);

  it.each(STATES)("muestra el rótulo visible del estado «%s» con su icono oculto", (state) => {
    const { container } = render(<StateBadge state={state} />);
    expect(screen.getByText(REPORT_STATE_COPY[state].label)).toBeVisible();
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(container.textContent).toBe(REPORT_STATE_COPY[state].label);
  });

  it("usa exactamente el vocabulario cerrado", () => {
    expect(STATES.map((state) => REPORT_STATE_COPY[state].label)).toEqual([
      "Medido", "No medido", "Incompleto", "No evaluable", "No se completó",
    ]);
  });

  it("solo «Medido» lleva el tono de correcto; ningún estado usa el rojo de infracción", () => {
    for (const state of STATES) {
      const { container } = render(<StateBadge state={state} />);
      const chip = container.querySelector(".ds-report-chip");
      expect(chip?.classList.contains("ds-report-chip--fail")).toBe(false);
      expect(chip?.classList.contains("ds-report-chip--ok")).toBe(state === "measured");
      cleanup();
    }
  });

  it("muestra la explicación llana solo si se pide", () => {
    const { rerender } = render(<StateBadge state="not-measured" />);
    expect(screen.queryByText(REPORT_STATE_COPY["not-measured"].explanation)).toBeNull();
    rerender(<StateBadge state="not-measured" withExplanation />);
    expect(screen.getByText(REPORT_STATE_COPY["not-measured"].explanation)).toBeVisible();
  });

  it("ninguna explicación afirma que el sitio cumple, está bien o es seguro", () => {
    for (const state of STATES) {
      expect(REPORT_STATE_COPY[state].explanation).not.toMatch(/cumple|est[aá] bien|es seguro/iu);
    }
  });
});
