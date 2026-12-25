import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1 } from "../legal-texts/approved-legal-texts.js";
import { findVocabularyViolations } from "./published-vocabulary.js";

describe("findVocabularyViolations", () => {
  it("accepts a clean text without legal consequences", () => {
    expect(findVocabularyViolations("Hecho medido sin calificación.", { expectLegalConsequences: false })).toEqual([]);
  });

  it("accepts the approved block exactly once", () => {
    const text = `Introducción. ${PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1} Final.`;
    expect(findVocabularyViolations(text, { expectLegalConsequences: true })).toEqual([]);
  });

  it.each(["ilegal", "Vende datos", "sanción impuesta", "susceptible de sanción", "posible incumplimiento", "Evaluación ética", "infracción leve", "incumple el artículo"])(
    "rejects the forbidden phrase «%s»",
    (phrase) => {
      const violations = findVocabularyViolations(`Texto con ${phrase} aquí.`, { expectLegalConsequences: false });
      expect(violations).toHaveLength(1);
      expect(violations[0]).toContain("Expresión prohibida");
    },
  );

  it("rejects a euro sign outside the common block", () => {
    expect(findVocabularyViolations("Multa de 100 €.", { expectLegalConsequences: false })).toEqual([
      "Cifra económica («€») fuera del bloque jurídico común.",
    ]);
  });

  it("rejects a missing or repeated common block", () => {
    const block = PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1;
    expect(findVocabularyViolations("Sin bloque.", { expectLegalConsequences: true })).toHaveLength(1);
    expect(findVocabularyViolations(`${block} ${block}`, { expectLegalConsequences: true })).toHaveLength(1);
    expect(findVocabularyViolations(block, { expectLegalConsequences: false })).toHaveLength(1);
  });
});
