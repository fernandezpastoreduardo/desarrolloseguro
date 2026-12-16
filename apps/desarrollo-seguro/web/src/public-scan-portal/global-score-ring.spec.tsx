import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalScoreRing } from "./global-score-ring.js";

describe("GlobalScoreRing", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each([
    ["review", "Puntuación global: en revisión"],
    ["not_available", "Puntuación global: no disponible en este informe"],
  ] as const)("keeps the existing accessible label for %s", (status, accessibleLabel) => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<GlobalScoreRing score={null} status={status} />);

    expect(screen.getByRole("img", { name: accessibleLabel })).toBeVisible();
    expect(screen.getByText("—")).toBeVisible();
    expect(document.querySelector(".ds-portal__score-ring")).toHaveAttribute("data-score-band", "unknown");
  });

  it("labels an Ethics-only fallback inside the ring and in its accessible name", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<GlobalScoreRing score={44} status="review" />);

    expect(screen.getByRole("img", {
      name: "Puntuación global provisional basada solo en Legalidad: 44 de 100 puntos",
    })).toBeVisible();
    expect(screen.getByText("Legalidad")).toBeVisible();
    expect(screen.getByText("44")).toBeVisible();
  });

  it.each([
    [0, "Puntuación global: 0 de 100 puntos", "low", 2 * Math.PI * 52],
    [100, "Puntuación global: 100 de 100 puntos", "excellent", 0],
  ] as const)("renders score %i using the received value and existing band", (score, accessibleLabel, band, offset) => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<GlobalScoreRing score={score} status="scored" />);

    const ring = document.querySelector(".ds-portal__score-ring");
    expect(screen.getByRole("img", { name: accessibleLabel })).toBeVisible();
    expect(ring).toHaveAttribute("data-score-band", band);
    expect(screen.getByText(String(score))).toBeVisible();
    expect(Number(document.querySelector(".ds-portal__score-ring-progress")?.getAttribute("stroke-dashoffset")))
      .toBeCloseTo(offset);
  });
});
