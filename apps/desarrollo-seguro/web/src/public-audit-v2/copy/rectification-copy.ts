/** Marca de rectificación. Literales del dictamen 33 (decidido por el abogado). */
export const RECTIFICATION_HEADING = "Informe marcado como rectificado";

export const RECTIFICATION_TEXT = {
  beforeDate: "Tras una revisión realizada el ",
  beforeTime: " a las ",
  afterTime: " UTC, este informe ha sido marcado como rectificado. El informe original se conserva tal como se publicó, sin cambios. ",
} as const;

export const RECTIFICATION_UNDETERMINED_TEXT =
  "La revisión afecta a uno o más elementos del análisis que requieren comprobación adicional. El resultado original puede contener un error.";

export function rectificationElementText(element: string): string {
  return `La rectificación afecta ${element}. El resultado original puede contener un error en ese aspecto.`;
}

/** El [elemento] del dictamen: hallazgo, clasificación o nota. El título es el ya publicado del hallazgo. */
export const RECTIFICATION_ELEMENT = {
  finding: (title: string) => `al hallazgo «${title}»`,
  finding_classification: (title: string) => `a la clasificación del hallazgo «${title}»`,
  score: "a la nota",
} as const;
