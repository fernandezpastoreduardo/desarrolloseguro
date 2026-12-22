import { describe, expect, it } from "vitest";
import { formatHistoryDate, presentHistoryEntry } from "./public-audit-v2-history-presenter.js";

const ID = "123e4567-e89b-42d3-a456-426614174200";
const base = { reportId: ID, hostname: "example.org", completedAt: "2026-12-19T09:44:00.000Z", methodology: "previous" as const };

describe("history presenter", () => {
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
});
