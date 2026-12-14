import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ScanProgress, type ScanProgressPhase } from "./scan-progress.js";

const PHASE_CASES: Array<[ScanProgressPhase, string, boolean]> = [
  ["submitting", "Estamos registrando la solicitud. Puede tardar unos segundos.", false],
  ["queued", "La solicitud está en cola y empezará cuando haya un turno disponible.", true],
  ["running", "Estamos comprobando esta dirección. El tiempo depende de las pruebas necesarias.", true],
];

describe("ScanProgress", () => {
  afterEach(cleanup);

  it.each(PHASE_CASES)("preserves the accessible presentation for %s", (phase, description, hasTrack) => {
    const { container } = render(<ScanProgress phase={phase} />);
    const progress = screen.getByRole("progressbar", { name: "Progreso del análisis" });

    expect(progress).toHaveAttribute("aria-valuetext", description);
    expect(progress).toHaveAttribute("aria-busy", "true");
    expect(progress).toHaveAttribute("data-phase", phase);
    expect(screen.getByText(description)).toHaveClass("ds-portal__scan-progress-label");
    expect(container.querySelector(".ds-portal__spinner")).toHaveAttribute("aria-hidden", "true");
    const track = container.querySelector(".ds-portal__scan-progress-track");
    const indicator = container.querySelector(".ds-portal__scan-progress-indicator");
    if (hasTrack) {
      expect(track).not.toBeNull();
      expect(indicator).not.toBeNull();
    } else {
      expect(track).toBeNull();
      expect(indicator).toBeNull();
    }
  });
});
