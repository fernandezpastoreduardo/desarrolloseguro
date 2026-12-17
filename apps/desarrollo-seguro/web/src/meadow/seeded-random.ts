// Generador pseudoaleatorio determinista (congruencial lineal), el mismo de la lámina v3.
// Con la misma semilla produce siempre la misma secuencia en [0, 1).
export type RandomSource = () => number;

export function createSeededRandom(seed: number): RandomSource {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
