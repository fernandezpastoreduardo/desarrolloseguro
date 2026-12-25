import { PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1 } from "../legal-texts/approved-legal-texts.js";

/** Expresiones que ningún texto publicado puede contener (spec §5.2, norma 19). */
export const FORBIDDEN_PUBLISHED_PHRASES = [
  "ilegal",
  "vende datos",
  "sanción impuesta",
  "susceptible de sanción",
  "posible incumplimiento",
  // Dictamen #15, B.5: la nota global se llama «Evaluación global»; «Evaluación ética» queda fuera de la interfaz V2.
  "evaluación ética",
  // Dictamen 39, p.2: sin calificación administrativa ni gravedad sancionadora.
  "infracción leve",
  "incumple el artículo",
] as const;

export type VocabularyOptions = {
  /** Si hay consecuencias legales, el bloque común debe aparecer exactamente una vez; si no, ninguna. */
  expectLegalConsequences: boolean;
};

/**
 * Comprueba el vocabulario del texto visible de un informe y devuelve las violaciones (lista vacía si cumple).
 * El bloque común aprobado se retira antes de buscar, para contar sus apariciones.
 */
export function findVocabularyViolations(renderedText: string, options: VocabularyOptions): string[] {
  const violations: string[] = [];
  const block = PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1;
  const blockCount = renderedText.split(block).length - 1;
  const expected = options.expectLegalConsequences ? 1 : 0;
  if (blockCount !== expected) {
    violations.push(`El bloque jurídico común aparece ${blockCount} veces; se esperaban ${expected}.`);
  }
  const outsideBlock = renderedText.split(block).join(" ");
  const lowered = outsideBlock.toLocaleLowerCase("es");
  for (const phrase of FORBIDDEN_PUBLISHED_PHRASES) {
    if (lowered.includes(phrase)) violations.push(`Expresión prohibida fuera del bloque común: «${phrase}».`);
  }
  if (outsideBlock.includes("€")) violations.push("Cifra económica («€») fuera del bloque jurídico común.");
  return violations;
}
