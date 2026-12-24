import { describe, expect, it } from "vitest";
import { SCORE_V3_COPY } from "./copy/score-v3-copy.js";
import { formatHistoryDate, presentHistoryEntry } from "./public-audit-v2-history-presenter.js";

const ID = "123e4567-e89b-42d3-a456-426614174200";
const base = {
  reportId: ID,
  hostname: "example.org",
  completedAt: "2026-12-19T09:44:00.000Z",
  methodology: "previous" as const,
  provisional: false, provisionalHttpNote: false,
};

describe("history presenter", () => {
  it("T1 (dictamen 25): with the provisional HTTP note the score is not printed, only the approved note text", () => {
    const view = presentHistoryEntry({ ...base, status: "incomplete", score: 50, provisionalHttpNote: true });
    expect(view.scoreText).toBe("Nota provisional no disponible");
    expect(view.scoreText).not.toMatch(/\d/);
    expect(presentHistoryEntry({ ...base, status: "complete", score: 50, provisional: false, provisionalHttpNote: false }).scoreText)
      .toBe("Evaluación global: 50 de 100");
  });

  it("formats the date with the Madrid hour", () => {
    expect(formatHistoryDate("2026-12-19T09:44:00.000Z")).toBe("19 dic 2026, 10:44");
    expect(formatHistoryDate("2026-11-02T17:10:00.000Z")).toBe("2 nov 2026, 18:10");
  });

  it("presents a scored complete report", () => {
    expect(presentHistoryEntry({ ...base, status: "complete", score: 61 })).toEqual({
      key: ID,
      href: `/app/v2/?audit-report=${ID}&audit-host=example.org`,
      title: "Informe del 19 dic 2026, 10:44",
      statusLabel: "Completado",
      scoreText: "Evaluación global: 61 de 100",
      hasScore: true,
      methodologyChip: "Metodología anterior",
      provisionalChip: null,
    });
  });

  it("explains why there is no score and never prints a number", () => {
    const view = presentHistoryEntry({ ...base, status: "incomplete", score: null });
    expect(view.statusLabel).toBe("Terminado con partes sin comprobar");
    expect(view.scoreText).toBe("Sin nota · no se pudo comprobar lo suficiente");
    expect(view.hasScore).toBe(false);
  });

  it("keeps a score of zero as a real score", () => {
    expect(presentHistoryEntry({ ...base, status: "failed", score: 0 })).toMatchObject({
      statusLabel: "No se completó",
      scoreText: "Evaluación global: 0 de 100",
      hasScore: true,
    });
  });

  it("T6-1b: the chip appears only with a previous methodology and a numeric score, and its text comes from SCORE_V3_COPY", () => {
    const previous = presentHistoryEntry({ ...base, status: "complete", score: 61 });
    expect(previous.methodologyChip).toBe(SCORE_V3_COPY.previousMethodologyLabel);
    expect(presentHistoryEntry({ ...base, methodology: "current", status: "complete", score: 61 }).methodologyChip).toBeNull();
    expect(presentHistoryEntry({ ...base, status: "failed", score: 0 }).methodologyChip).toBe(SCORE_V3_COPY.previousMethodologyLabel);
  });

  // Pendiente de confirmar con el usuario (spec §12 T6-1b): por defecto no se pinta chip sin nota.
  it("T6-1b: a previous methodology without a score paints no chip (pending confirmation)", () => {
    expect(presentHistoryEntry({ ...base, status: "incomplete", score: null }).methodologyChip).toBeNull();
    expect(presentHistoryEntry({ ...base, methodology: "current", status: "incomplete", score: null }).methodologyChip).toBeNull();
  });
});

describe("history presenter: cifra provisional", () => {
  const entry = { ...base, status: "complete" as const, score: 70, methodology: "current" as const };

  it("marca «Provisional» junto a la cifra", () => {
    expect(presentHistoryEntry({ ...entry, provisional: true, provisionalHttpNote: false }).provisionalChip).toBe("Provisional");
  });

  it("no la marca si es definitiva, si no hay cifra o si el aviso HTTP ya la sustituye", () => {
    for (const change of [{ provisional: false }, { provisional: true, score: null }, { provisional: true, provisionalHttpNote: true }]) {
      expect(presentHistoryEntry({ ...entry, provisionalHttpNote: false, ...change }).provisionalChip).toBeNull();
    }
  });
});
