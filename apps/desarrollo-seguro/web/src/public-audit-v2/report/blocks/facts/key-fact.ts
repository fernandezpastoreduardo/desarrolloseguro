import type { PictogramName } from "../../../ui/pictogram-shapes.js";

/** Un hecho de «Lo que debes saber»: una tarjeta corta con pictograma. Los jurídicos no pasan por aquí: tienen la suya. */
export type KeyFact = {
  readonly id: string;
  readonly pictogram: PictogramName;
  /** Rótulo de nivel («Hallazgo técnico»); `null` si el hecho no es un hallazgo. */
  readonly tag: string | null;
  readonly title: string | null;
  readonly sentences: readonly string[];
};
