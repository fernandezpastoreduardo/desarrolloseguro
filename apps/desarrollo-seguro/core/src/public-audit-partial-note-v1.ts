/**
 * Nota parcial numérica v1 (dictamen 26.3). Especificación:
 * agentic-guidelines/desarrollo-seguro/public-audit-partial-note-v1.md
 *
 * Función pura: recibe el perfil con sus pesos enteros y el estado de cada criterio,
 * y devuelve la cifra publicable o la ausencia de cifra. No conoce API, UI ni textos.
 * Todo el cálculo es aritmética entera para que el redondeo .5 hacia arriba sea exacto.
 */

export type PartialNoteStatusV1 = "superado" | "fallido" | "no_evaluado";

export type PartialNoteCriterionV1 = {
  readonly id: string;
  readonly dimension: string;
  /** Entero positivo fijado antes del análisis. */
  readonly weight: number;
};

export type PartialNoteProfileV1 = {
  readonly criteria: readonly PartialNoteCriterionV1[];
  /** Dimensiones que el perfil aplicable no incluye: sus criterios no cuentan en ninguna suma. */
  readonly excludedDimensions: readonly string[];
};

export type PartialNoteResultsV1 = Readonly<Record<string, PartialNoteStatusV1>>;

/** Tope de la cifra publicada (dictamen 26.3). */
export const PARTIAL_NOTE_PUBLISHED_CAP_V1 = 50;

/** Mínimo del peso del perfil que debe estar evaluado para publicar cifra (dictamen 26.3). */
const MIN_EVALUATED_PERCENT_V1 = 50;

/** Completitud de la observación: «completa» solo si todos los criterios del perfil aplicable tienen resultado. */
export type PartialNoteCompletenessV1 = "completa" | "parcial";

/**
 * Campos comunes a toda salida (dictamen 29.B): siempre provisional, con cobertura y completitud, fuera de rankings y de
 * comparativas (también al 100 %), y nunca equivalente a la nota global ordinaria.
 */
type PartialNoteCommonV1 = {
  readonly provisional: true;
  readonly completitud: PartialNoteCompletenessV1;
  readonly pesoEvaluado: number;
  readonly pesoPerfil: number;
  readonly excluidaDeRankings: true;
  readonly excluidaDeComparativas: true;
  readonly notaGlobalOrdinaria: false;
};

export type PartialNoteResultV1 =
  | (PartialNoteCommonV1 & {
      readonly kind: "con_cifra";
      readonly valor: number;
      readonly notaSinTope: number;
      readonly topeAplicado: boolean;
    })
  | (PartialNoteCommonV1 & {
      readonly kind: "sin_cifra";
    });

const INVALID = "public_audit_partial_note_v1_invalid_input";
const STATUSES: ReadonlySet<string> = new Set<PartialNoteStatusV1>(["superado", "fallido", "no_evaluado"]);

/** Calcula la nota parcial del perfil aplicable. Lanza error ante entradas inválidas. */
export function computePartialNoteV1(
  profile: PartialNoteProfileV1,
  results: PartialNoteResultsV1,
): PartialNoteResultV1 {
  validateInput(profile, results);

  const excluded = new Set(profile.excludedDimensions);
  let pesoPerfil = 0;
  let pesoEvaluado = 0;
  let pesoSuperado = 0;
  let sinResultado = 0;

  for (const criterion of profile.criteria) {
    if (excluded.has(criterion.dimension)) continue;
    pesoPerfil += criterion.weight;
    const status = results[criterion.id];
    if (status === "superado") {
      pesoEvaluado += criterion.weight;
      pesoSuperado += criterion.weight;
    } else if (status === "fallido") {
      pesoEvaluado += criterion.weight;
    } else {
      sinResultado += 1;
    }
  }

  if (pesoPerfil === 0) throw new Error(INVALID);

  const common: PartialNoteCommonV1 = {
    provisional: true,
    completitud: sinResultado === 0 ? "completa" : "parcial",
    pesoEvaluado,
    pesoPerfil,
    excluidaDeRankings: true,
    excluidaDeComparativas: true,
    notaGlobalOrdinaria: false,
  };

  if (pesoEvaluado * 100 < MIN_EVALUATED_PERCENT_V1 * pesoPerfil) {
    return { kind: "sin_cifra", ...common };
  }

  const notaSinTope = Math.floor((200 * pesoSuperado + pesoEvaluado) / (2 * pesoEvaluado));
  return {
    kind: "con_cifra",
    ...common,
    valor: Math.min(notaSinTope, PARTIAL_NOTE_PUBLISHED_CAP_V1),
    notaSinTope,
    topeAplicado: notaSinTope > PARTIAL_NOTE_PUBLISHED_CAP_V1,
  };
}

function validateInput(profile: PartialNoteProfileV1, results: PartialNoteResultsV1): void {
  if (profile.criteria.length === 0) throw new Error(INVALID);

  const ids = new Set<string>();
  for (const criterion of profile.criteria) {
    if (ids.has(criterion.id)) throw new Error(INVALID);
    ids.add(criterion.id);
    if (!Number.isInteger(criterion.weight) || criterion.weight <= 0) throw new Error(INVALID);
  }

  for (const criterion of profile.criteria) {
    if (excludesResult(profile, criterion)) continue;
    if (!Object.hasOwn(results, criterion.id)) throw new Error(INVALID);
  }

  for (const id of Object.keys(results)) {
    if (!ids.has(id)) throw new Error(INVALID);
    const status = results[id];
    if (status === undefined || !STATUSES.has(status)) throw new Error(INVALID);
  }
}

/** Un criterio de dimensión excluida no necesita resultado: no entra en el perfil aplicable. */
function excludesResult(profile: PartialNoteProfileV1, criterion: PartialNoteCriterionV1): boolean {
  return profile.excludedDimensions.includes(criterion.dimension);
}
