import { describe, expect, it } from "vitest";
import { computePartialNoteFromDimensionsV1 } from "./public-audit-partial-note-dimensions-v1.js";
import type { DimensionState } from "./public-audit-rubric-v3-score.js";

const WEIGHTS = { privacy: 45, legal: 45, performance: 10 } as const;
const scored = (score: number): DimensionState => ({ status: "scored", score });

describe("computePartialNoteFromDimensionsV1 (decisión del desarrollador 2026-12-24)", () => {
  it("uses each measured dimension score as partial credit weighted by its V3 weight", () => {
    // (45·80 + 45·60 + 10·100) / 100 = 73
    const result = computePartialNoteFromDimensionsV1(
      { privacy: scored(80), legal: scored(60), performance: scored(100) },
      WEIGHTS,
    );
    expect(result).toMatchObject({
      kind: "con_cifra",
      notaSinTope: 73,
      valor: 50,
      topeAplicado: true,
      pesoEvaluado: 100,
      pesoPerfil: 100,
      completitud: "completa",
      provisional: true,
      excluidaDeRankings: true,
      excluidaDeComparativas: true,
      notaGlobalOrdinaria: false,
    });
  });

  it("rounds .5 up and publishes the real value below the cap", () => {
    // (45·20 + 45·30 + 10·40) / 100 = 26,5 → 27
    const result = computePartialNoteFromDimensionsV1(
      { privacy: scored(20), legal: scored(30), performance: scored(40) },
      WEIGHTS,
    );
    expect(result).toMatchObject({ kind: "con_cifra", notaSinTope: 27, valor: 27, topeAplicado: false });
  });

  it("treats a not_applicable dimension as excluded from numerator and denominator", () => {
    // privacy 40 (45) + legal 40 (45); performance excluded → (45·40+45·40)/90 = 40
    const result = computePartialNoteFromDimensionsV1(
      { privacy: scored(40), legal: scored(40), performance: { status: "not_applicable" } },
      WEIGHTS,
    );
    expect(result).toMatchObject({ kind: "con_cifra", notaSinTope: 40, pesoPerfil: 90, pesoEvaluado: 90, completitud: "completa" });
  });

  it("a not_evaluated dimension is not evaluated: it lowers coverage and never counts as 0", () => {
    // privacy 90 (45) evaluated of 100 → 45 % < 50 % → sin cifra
    const below = computePartialNoteFromDimensionsV1(
      { privacy: scored(90), legal: { status: "not_evaluated" }, performance: { status: "not_evaluated" } },
      WEIGHTS,
    );
    expect(below).toEqual({
      kind: "sin_cifra",
      pesoEvaluado: 45,
      pesoPerfil: 100,
      provisional: true,
      completitud: "parcial",
      excluidaDeRankings: true,
      excluidaDeComparativas: true,
      notaGlobalOrdinaria: false,
    });

    // privacy 90 (45) + legal 80 (45) = 90 of 100 → cifra, parcial, nota (45·90+45·80)/90 = 85 → 50 publicado
    const above = computePartialNoteFromDimensionsV1(
      { privacy: scored(90), legal: scored(80), performance: { status: "not_evaluated" } },
      WEIGHTS,
    );
    expect(above).toMatchObject({ kind: "con_cifra", notaSinTope: 85, valor: 50, completitud: "parcial", pesoEvaluado: 90 });
  });

  it("with no measured dimension gives no figure, never 0", () => {
    const none = computePartialNoteFromDimensionsV1(
      { privacy: { status: "not_evaluated" }, legal: { status: "not_evaluated" }, performance: { status: "not_evaluated" } },
      WEIGHTS,
    );
    expect(none).toMatchObject({ kind: "sin_cifra", pesoEvaluado: 0, pesoPerfil: 100 });
  });
});
