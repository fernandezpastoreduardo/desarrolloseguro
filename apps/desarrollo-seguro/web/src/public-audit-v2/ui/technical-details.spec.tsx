import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReportLevelId } from "../copy/report-level-copy.js";
import { TechnicalDetails } from "./technical-details.js";

describe("TechnicalDetails", () => {
  afterEach(cleanup);

  it("está cerrado por defecto y su resumen es el control de apertura", () => {
    const { container } = render(<TechnicalDetails summary="Detalle técnico: cookies">dato</TechnicalDetails>);
    const details = container.querySelector("details");
    expect(details).not.toHaveAttribute("open");
    expect(screen.getByText("Detalle técnico: cookies").tagName).toBe("SUMMARY");
    expect(details?.querySelector("summary")).not.toBeNull();
    expect(screen.getByText("dato")).toBeInTheDocument();
  });

  it("acepta contenido de los niveles que no son incumplimiento acreditado", () => {
    const levels: Exclude<ReportLevelId, "legal-proven">[] = ["pending-confirmation", "measured-fact", "review-hint"];
    for (const level of levels) {
      const { container } = render(<TechnicalDetails summary="x" level={level}>y</TechnicalDetails>);
      expect(container.querySelector("details")).not.toBeNull();
      cleanup();
    }
  });

  it("rechaza un modelo de nivel «incumplimiento legal acreditado» (norma 19)", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() =>
      render(<TechnicalDetails summary="x" level={"legal-proven" as never}>texto jurídico</TechnicalDetails>),
    ).toThrow(/incumplimiento legal acreditado/u);
    error.mockRestore();
  });
});
