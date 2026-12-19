import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { REPORT_LEVEL_LABEL, type ReportLevelId } from "../copy/report-level-copy.js";
import { LevelBadge } from "./level-badge.js";

const LEVELS = Object.keys(REPORT_LEVEL_LABEL) as ReportLevelId[];

describe("LevelBadge", () => {
  afterEach(cleanup);

  it.each(LEVELS)("muestra el rótulo visible del nivel «%s»", (level) => {
    const { container } = render(<LevelBadge level={level} />);
    expect(screen.getByText(REPORT_LEVEL_LABEL[level])).toBeVisible();
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("usa los rótulos aprobados en la lámina", () => {
    expect(REPORT_LEVEL_LABEL).toEqual({
      "legal-proven": "Incumplimiento legal acreditado",
      "pending-confirmation": "Pendiente de confirmar",
      "measured-fact": "Hecho medido",
      "review-hint": "Pista de revisión",
    });
  });

  it("el rojo de infracción es exclusivo de «Incumplimiento legal acreditado»", () => {
    for (const level of LEVELS) {
      const { container } = render(<LevelBadge level={level} />);
      const isFail = container.querySelector(".ds-report-chip--fail") !== null;
      expect(isFail).toBe(level === "legal-proven");
      cleanup();
    }
  });
});
