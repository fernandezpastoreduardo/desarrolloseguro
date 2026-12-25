import { describe, expect, it } from "vitest";
import { NO_SCORE_COVERAGE_TEXT, PROVISIONAL_NOTE_TEXT } from "@desarrolloseguro/core/public-audit-rubric-v4-copy";
import { selectVerdict } from "./verdict-presenter.js";
import { reportWithScoreV4 } from "./verdict-score-v4-fixtures.js";

describe("DIC40D: lector web de scoreV4", () => {
  it("con bloque scoreV4 la nota mostrada es la V4 y metodología actual; cobertura en cifras", () => {
    const verdict = selectVerdict(reportWithScoreV4({ score: 78 }));
    expect(verdict.score).toEqual({ kind: "scored", value: 78, methodology: "current", provisional: false });
    expect(verdict.coverage).toEqual({ resolved: 4, total: 4 });
    expect(verdict.rankingEligible).toBe(true);
  });

  it("P7/P5: nota provisional V4 con observación incompleta muestra cifra, marca provisional y no oculta la nota", () => {
    const verdict = selectVerdict(reportWithScoreV4({
      score: 77, provisional: true, resolvedChecks: 3, totalChecks: 4,
      dimensions: {
        privacy: { status: "scored", score: 80 }, legal: { status: "not_evaluated" },
        performance: { status: "scored", score: 60 }, security: { status: "scored", score: 80 },
      },
      coverage: 65,
    }, "incomplete"));
    expect(verdict.score).toEqual({ kind: "scored", value: 77, methodology: "current", provisional: true });
    expect(verdict.scoreHidden).toBe(false);
    expect(verdict.provisionalHttpNote).toBeNull();
    expect(verdict.coverage).toEqual({ resolved: 3, total: 4 });
    expect(verdict.rankingEligible).toBe(false);
    expect(PROVISIONAL_NOTE_TEXT).toBe("Nota calculada con las comprobaciones que se pudieron evaluar.");
  });

  it("P3 con M = 0: sin dimensiones aplicables no hay cifra y se muestra el literal del dictamen 40", () => {
    const verdict = selectVerdict(reportWithScoreV4({
      score: null, unavailableReason: "coverage_below_minimum", coverage: 0, resolvedChecks: 0, totalChecks: 0, provisional: false,
      dimensions: {
        privacy: { status: "not_applicable" }, legal: { status: "not_applicable" },
        performance: { status: "not_applicable" }, security: { status: "not_applicable" },
      },
    }));
    expect(verdict.score).toMatchObject({ kind: "unavailable", reason: NO_SCORE_COVERAGE_TEXT });
    expect(verdict.coverage).toBeNull();
  });

  it("P3: sin cobertura mínima no hay cifra y el texto es el literal del dictamen 40", () => {
    const verdict = selectVerdict(reportWithScoreV4({
      score: null, unavailableReason: "coverage_below_minimum", coverage: 35, resolvedChecks: 1, totalChecks: 4, provisional: false,
      dimensions: {
        privacy: { status: "scored", score: 80 }, legal: { status: "not_evaluated" },
        performance: { status: "not_evaluated" }, security: { status: "not_evaluated" },
      },
    }));
    expect(verdict.score).toMatchObject({ kind: "unavailable", reason: NO_SCORE_COVERAGE_TEXT });
    expect(NO_SCORE_COVERAGE_TEXT).toBe(
      "Sin nota. No se ha alcanzado la cobertura mínima necesaria para calcular una nota provisional.",
    );
  });
});
