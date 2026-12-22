import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ScoreRing } from "./score-ring.js";
import { normalizeScore, RING_CIRCUMFERENCE, ringDashOffset } from "./score-ring-geometry.js";

afterEach(cleanup);

describe("ScoreRing", () => {
  it("anuncia «Evaluación global: N de 100» y no usa «%»", () => {
    const { container } = render(<ScoreRing score={44} />);
    expect(screen.getByRole("img", { name: "Evaluación global: 44 de 100" })).toBeInTheDocument();
    expect(container.textContent).toContain("44");
    expect(container.textContent).toContain("de 100");
    expect(container.textContent).not.toContain("%");
  });

  it("permite nombrar una dimensión", () => {
    render(<ScoreRing score={92} label="Seguridad" size="md" />);
    expect(screen.getByRole("img", { name: "Seguridad: 92 de 100" })).toBeInTheDocument();
  });

  it("redondea la nota y dibuja el arco proporcional", () => {
    const { container } = render(<ScoreRing score={44.4} />);
    expect(screen.getByRole("img", { name: "Evaluación global: 44 de 100" })).toBeInTheDocument();
    const arc = container.querySelector(".ds-score-ring__arc");
    expect(arc).toHaveAttribute("stroke-dashoffset", String(ringDashOffset(44)));
  });

  it("sin nota muestra «Sin nota» y el motivo, sin arco ni cifra", () => {
    const { container } = render(<ScoreRing score={null} reason="No se pudo comprobar lo suficiente." />);
    expect(screen.getByRole("img", { name: "Evaluación global: sin nota" })).toBeInTheDocument();
    expect(screen.getByText("Sin nota")).toBeInTheDocument();
    expect(screen.getByText("No se pudo comprobar lo suficiente.")).toBeInTheDocument();
    expect(container.querySelector(".ds-score-ring__arc")).toBeNull();
    expect(container.textContent).not.toMatch(/\d/);
  });

  it("una nota fuera de rango no se pinta como válida", () => {
    const { container } = render(<ScoreRing {...({ score: 140, reason: "Dato no válido." } as unknown as Parameters<typeof ScoreRing>[0])} />);
    expect(screen.getByRole("img", { name: "Evaluación global: sin nota" })).toBeInTheDocument();
    expect(container.querySelector(".ds-score-ring__arc")).toBeNull();
  });

  it("dos anillos tienen degradados con id distinto", () => {
    const { container } = render(<><ScoreRing score={10} /><ScoreRing score={90} /></>);
    const ids = [...container.querySelectorAll("linearGradient")].map((g) => g.id);
    expect(new Set(ids).size).toBe(2);
  });
});

describe("score-ring-geometry", () => {
  it("normaliza notas", () => {
    expect(normalizeScore(0)).toBe(0);
    expect(normalizeScore(100)).toBe(100);
    expect(normalizeScore(-1)).toBeNull();
    expect(normalizeScore(Number.NaN)).toBeNull();
    expect(normalizeScore(null)).toBeNull();
  });
  it("calcula el desplazamiento del trazo", () => {
    expect(ringDashOffset(0)).toBeCloseTo(RING_CIRCUMFERENCE, 1);
    expect(ringDashOffset(100)).toBe(0);
    expect(ringDashOffset(44)).toBeCloseTo(112.6, 1);
  });
});
