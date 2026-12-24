import { describe, expect, it } from "vitest";
import {
  computePartialNoteV1,
  type PartialNoteCriterionV1,
  type PartialNoteProfileV1,
  type PartialNoteResultsV1,
  type PartialNoteStatusV1,
} from "./public-audit-partial-note-v1.js";

/** Construye un perfil y resultados a partir de filas [id, dimensión, peso, estado]. */
function build(
  rows: readonly (readonly [string, string, number, PartialNoteStatusV1])[],
  excludedDimensions: readonly string[] = [],
): { profile: PartialNoteProfileV1; results: PartialNoteResultsV1 } {
  const criteria: PartialNoteCriterionV1[] = rows.map(([id, dimension, weight]) => ({ id, dimension, weight }));
  const results: Record<string, PartialNoteStatusV1> = {};
  for (const [id, , , status] of rows) results[id] = status;
  return { profile: { criteria, excludedDimensions: [...excludedDimensions] }, results };
}

const ONE_DIM = (rows: readonly (readonly [string, number, PartialNoteStatusV1])[]) =>
  build(rows.map(([id, weight, status]) => [id, "A", weight, status] as const));

describe("computePartialNoteV1 (dictamen 26.3)", () => {
  it("CA1: sums weights, not criteria (pesos distintos)", () => {
    const { profile, results } = build([
      ["c1", "A", 3, "superado"],
      ["c2", "A", 1, "fallido"],
    ]);
    expect(computePartialNoteV1(profile, results)).toEqual({
      kind: "con_cifra",
      valor: 50,
      notaSinTope: 75,
      topeAplicado: true,
      pesoEvaluado: 4,
      pesoPerfil: 4,
      provisional: true,
      completitud: "completa",
      excluidaDeRankings: true,
      excluidaDeComparativas: true,
      notaGlobalOrdinaria: false,
    });
  });

  it("CA2: non-evaluated criteria stay out of numerator and denominator", () => {
    const { profile, results } = build([
      ["c1", "A", 30, "superado"],
      ["c2", "A", 10, "fallido"],
      ["c3", "A", 50, "superado"],
      ["c4", "A", 10, "no_evaluado"],
    ]);
    const result = computePartialNoteV1(profile, results);
    expect(result).toMatchObject({ kind: "con_cifra", notaSinTope: 89, valor: 50, pesoEvaluado: 90, pesoPerfil: 100 });
  });

  it("CA3: nothing evaluated gives no figure, never 0", () => {
    const { profile, results } = ONE_DIM([
      ["c1", 1, "no_evaluado"],
      ["c2", 1, "no_evaluado"],
    ]);
    expect(computePartialNoteV1(profile, results)).toEqual({
      kind: "sin_cifra",
      pesoEvaluado: 0,
      pesoPerfil: 2,
      provisional: true,
      completitud: "parcial",
      excluidaDeRankings: true,
      excluidaDeComparativas: true,
      notaGlobalOrdinaria: false,
    });
  });

  it("CA4 borde 49,9 %: 499 of 1000 evaluated gives no figure", () => {
    const { profile, results } = ONE_DIM([
      ["c1", 499, "superado"],
      ["c2", 501, "no_evaluado"],
    ]);
    expect(computePartialNoteV1(profile, results)).toEqual({
      kind: "sin_cifra",
      pesoEvaluado: 499,
      pesoPerfil: 1000,
      provisional: true,
      completitud: "parcial",
      excluidaDeRankings: true,
      excluidaDeComparativas: true,
      notaGlobalOrdinaria: false,
    });
  });

  it("CA4 borde 50 %: 500 of 1000 evaluated gives a figure", () => {
    const { profile, results } = ONE_DIM([
      ["c1", 250, "superado"],
      ["c2", 250, "fallido"],
      ["c3", 500, "no_evaluado"],
    ]);
    expect(computePartialNoteV1(profile, results)).toMatchObject({ kind: "con_cifra", notaSinTope: 50, valor: 50 });
  });

  it("CA5 rounds .5 up: 1 of 8 → 12,5 → 13", () => {
    const { profile, results } = ONE_DIM([
      ["c1", 1, "superado"],
      ["c2", 7, "fallido"],
    ]);
    expect(computePartialNoteV1(profile, results)).toMatchObject({ kind: "con_cifra", notaSinTope: 13, valor: 13 });
  });

  it("CA5 rounds to nearest: 1 of 3 → 33,3 → 33", () => {
    const { profile, results } = ONE_DIM([
      ["c1", 1, "superado"],
      ["c2", 2, "fallido"],
    ]);
    expect(computePartialNoteV1(profile, results)).toMatchObject({ kind: "con_cifra", notaSinTope: 33, valor: 33 });
  });

  it("CA6 caps the published value at 50 and keeps real values below it", () => {
    const capped = ONE_DIM([
      ["c1", 4, "superado"],
      ["c2", 1, "fallido"],
    ]);
    expect(computePartialNoteV1(capped.profile, capped.results)).toMatchObject({
      kind: "con_cifra",
      notaSinTope: 80,
      valor: 50,
      topeAplicado: true,
    });

    const below = ONE_DIM([
      ["c1", 1, "superado"],
      ["c2", 1, "fallido"],
      ["c3", 1, "fallido"],
      ["c4", 1, "fallido"],
    ]);
    expect(computePartialNoteV1(below.profile, below.results)).toMatchObject({
      kind: "con_cifra",
      notaSinTope: 25,
      valor: 25,
      topeAplicado: false,
    });
  });

  it("keeps an all-failed evaluation at 0 as a real score", () => {
    const { profile, results } = ONE_DIM([
      ["c1", 1, "fallido"],
      ["c2", 1, "fallido"],
    ]);
    expect(computePartialNoteV1(profile, results)).toMatchObject({ kind: "con_cifra", notaSinTope: 0, valor: 0 });
  });

  it("CA7 excluded dimension adds nothing to numerator or denominator, even with a result", () => {
    const { profile, results } = build(
      [
        ["a1", "A", 1, "superado"],
        ["a2", "A", 1, "fallido"],
        ["x1", "X", 5, "superado"],
      ],
      ["X"],
    );
    expect(computePartialNoteV1(profile, results)).toMatchObject({
      kind: "con_cifra",
      notaSinTope: 50,
      valor: 50,
      pesoEvaluado: 2,
      pesoPerfil: 2,
    });
  });

  it("CA7 excluded dimension does not count toward the 50 % threshold", () => {
    const { profile, results } = build(
      [
        ["a1", "A", 1, "superado"],
        ["a2", "A", 1, "no_evaluado"],
        ["x1", "X", 5, "no_evaluado"],
      ],
      ["X"],
    );
    expect(computePartialNoteV1(profile, results)).toMatchObject({
      kind: "con_cifra",
      notaSinTope: 100,
      valor: 50,
      pesoEvaluado: 1,
      pesoPerfil: 2,
    });
  });

  it("CA8 every output is marked as excluded from rankings", () => {
    const withFigure = ONE_DIM([["c1", 1, "superado"]]);
    const without = ONE_DIM([["c1", 1, "no_evaluado"]]);
    expect(computePartialNoteV1(withFigure.profile, withFigure.results).excluidaDeRankings).toBe(true);
    expect(computePartialNoteV1(without.profile, without.results).excluidaDeRankings).toBe(true);
  });

  it("dictamen 29.B: every output is provisional, with completeness, outside rankings and comparatives, never a global note", () => {
    const partial = ONE_DIM([
      ["c1", 1, "superado"],
      ["c2", 1, "no_evaluado"],
    ]);
    expect(computePartialNoteV1(partial.profile, partial.results)).toMatchObject({
      kind: "con_cifra",
      provisional: true,
      completitud: "parcial",
      excluidaDeRankings: true,
      excluidaDeComparativas: true,
      notaGlobalOrdinaria: false,
    });

    const complete = ONE_DIM([
      ["c1", 1, "superado"],
      ["c2", 1, "fallido"],
    ]);
    expect(computePartialNoteV1(complete.profile, complete.results)).toMatchObject({
      kind: "con_cifra",
      provisional: true,
      completitud: "completa",
      excluidaDeRankings: true,
      excluidaDeComparativas: true,
      notaGlobalOrdinaria: false,
    });

    const none = ONE_DIM([["c1", 1, "no_evaluado"]]);
    expect(computePartialNoteV1(none.profile, none.results)).toMatchObject({
      kind: "sin_cifra",
      provisional: true,
      completitud: "parcial",
      excluidaDeRankings: true,
      excluidaDeComparativas: true,
      notaGlobalOrdinaria: false,
    });
  });

  it("accepts an integer 0-100 as express partial credit per criterion", () => {
    const { profile } = build([
      ["d1", "A", 45, "superado"],
      ["d2", "A", 55, "superado"],
    ]);
    expect(computePartialNoteV1(profile, { d1: 80, d2: 40 })).toMatchObject({
      kind: "con_cifra",
      // (45·80 + 55·40) / 100 = 58
      notaSinTope: 58,
      valor: 50,
      pesoEvaluado: 100,
    });
  });

  it("rejects a partial credit outside 0-100 or not an integer", () => {
    const { profile } = build([
      ["d1", "A", 1, "superado"],
      ["d2", "A", 1, "superado"],
    ]);
    for (const credit of [101, -1, 50.5, Number.NaN]) {
      expect(() => computePartialNoteV1(profile, { d1: 10, d2: credit })).toThrow();
    }
  });

  it("rejects a non-integer weight instead of rounding it", () => {
    const { profile, results } = ONE_DIM([["c1", 1.5, "superado"]]);
    expect(() => computePartialNoteV1(profile, results)).toThrow();
  });

  it("rejects an applicable criterion without an explicit result", () => {
    const profile: PartialNoteProfileV1 = {
      criteria: [{ id: "c1", dimension: "A", weight: 1 }],
      excludedDimensions: [],
    };
    expect(() => computePartialNoteV1(profile, {})).toThrow();
  });

  it("rejects a result for an unknown criterion", () => {
    const { profile, results } = ONE_DIM([["c1", 1, "superado"]]);
    expect(() => computePartialNoteV1(profile, { ...results, ghost: "superado" })).toThrow();
  });

  it("rejects an unknown status", () => {
    const { profile } = ONE_DIM([["c1", 1, "superado"]]);
    expect(() => computePartialNoteV1(profile, { c1: "pendiente" as "superado" })).toThrow();
  });
});
