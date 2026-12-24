/**
 * Nota parcial numérica v1 desde las dimensiones V3 (decisión del desarrollador, 2026-12-24; especificación
 * agentic-guidelines/desarrollo-seguro/public-audit-partial-note-v1.md, sección «Dimensiones V3»).
 *
 * Cada dimensión es un criterio con su peso V3 (45/45/10 en la tabla normal). Una dimensión medida (`scored`) aporta su
 * puntuación 0-100 como crédito parcial expreso. `not_applicable` queda fuera de numerador y denominador. `not_evaluated`
 * cuenta como no evaluada: no suma al peso evaluado y baja la cobertura.
 */
import {
  computePartialNoteV1,
  type PartialNoteCreditV1,
  type PartialNoteResultV1,
} from "./public-audit-partial-note-v1.js";
import { DIMENSION_KEYS, type DimensionKey, type DimensionState } from "./public-audit-rubric-v3-score.js";

export type PartialNoteDimensionWeightsV1 = Readonly<Record<DimensionKey, number>>;

export function computePartialNoteFromDimensionsV1(
  dimensions: Readonly<Record<DimensionKey, DimensionState>>,
  weights: PartialNoteDimensionWeightsV1,
): PartialNoteResultV1 {
  const criteria = DIMENSION_KEYS.map((key) => ({ id: key, dimension: key, weight: weights[key] }));
  const excludedDimensions = DIMENSION_KEYS.filter((key) => dimensions[key].status === "not_applicable");
  const results: Record<string, PartialNoteCreditV1> = {};
  for (const key of DIMENSION_KEYS) {
    const state = dimensions[key];
    if (state.status === "scored") results[key] = state.score;
    else if (state.status === "not_evaluated") results[key] = "no_evaluado";
  }
  return computePartialNoteV1({ criteria, excludedDimensions }, results);
}
