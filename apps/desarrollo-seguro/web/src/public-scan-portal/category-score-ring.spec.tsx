import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CategoryScoreRing, getScoreBand } from "./category-score-ring.js";

describe("CategoryScoreRing", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows unknown score and preserves coverage in its accessible name", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<CategoryScoreRing label="Privacidad" score={null} assessedCriteria={2} totalCriteria={5} />);
    const ring = document.querySelector(".ds-portal__category-score-ring");

    expect(ring).toHaveAttribute("data-visible", "true");
    expect(ring).toHaveAttribute("data-score-state", "unknown");
    expect(ring).toHaveAttribute("data-score-band", "unknown");
    expect(ring).toHaveAttribute("aria-label", "Privacidad: sin puntuación; 2 de 5 aspectos evaluados");
    expect(screen.getByRole("img")).toHaveAttribute("aria-label", "Privacidad: sin puntuación; 2 de 5 aspectos evaluados");
    expect(screen.getByText("—")).toBeVisible();
    expect(screen.getByText("/100")).toBeVisible();
  });

  it("renders a scored ring with the received score and complete coverage", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<CategoryScoreRing label="Seguridad" score={90} assessedCriteria={4} totalCriteria={4} />);
    const ring = document.querySelector(".ds-portal__category-score-ring");

    expect(ring).toHaveAttribute("data-score-state", "scored");
    expect(ring).toHaveAttribute("data-score-band", "excellent");
    expect(ring).toHaveAttribute("aria-label", "Seguridad: 90 de 100 puntos; 4 de 4 aspectos evaluados");
    expect(screen.getByRole("img")).toHaveAttribute("viewBox", "0 0 84 84");
    expect(screen.getByText("90")).toBeVisible();
    expect(Number(document.querySelector(".ds-portal__category-score-ring-progress")?.getAttribute("stroke-dashoffset")))
      .toBeCloseTo(18.84955592153876);
  });
});

describe("getScoreBand", () => {
  it.each([
    [null, "unknown"],
    [74, "low"],
    [75, "good"],
    [89, "good"],
    [90, "excellent"],
  ] as const)("keeps the current band for %s", (score, expected) => {
    expect(getScoreBand(score)).toBe(expected);
  });
});
