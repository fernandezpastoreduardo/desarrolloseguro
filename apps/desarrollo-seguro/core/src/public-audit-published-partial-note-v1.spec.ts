import { describe, expect, it } from "vitest";
import { parseOptionalPublishedPartialNoteV1 } from "./public-audit-published-partial-note-v1.js";

const CON_CIFRA = {
  kind: "con_cifra",
  valor: 50,
  notaSinTope: 75,
  topeAplicado: true,
  pesoEvaluado: 100,
  pesoPerfil: 100,
  provisional: true,
  completitud: "completa",
  excluidaDeRankings: true,
  excluidaDeComparativas: true,
  notaGlobalOrdinaria: false,
};
const SIN_CIFRA = {
  kind: "sin_cifra",
  pesoEvaluado: 45,
  pesoPerfil: 100,
  provisional: true,
  completitud: "parcial",
  excluidaDeRankings: true,
  excluidaDeComparativas: true,
  notaGlobalOrdinaria: false,
};

describe("parseOptionalPublishedPartialNoteV1 (contrato aditivo)", () => {
  it("is absent-tolerant: without the field it returns no key (reports saved before the flag)", () => {
    expect(parseOptionalPublishedPartialNoteV1({})).toEqual({});
  });

  it("accepts a valid con_cifra and a valid sin_cifra", () => {
    expect(parseOptionalPublishedPartialNoteV1({ partialNoteV1: CON_CIFRA })).toEqual({ partialNoteV1: CON_CIFRA });
    expect(parseOptionalPublishedPartialNoteV1({ partialNoteV1: SIN_CIFRA })).toEqual({ partialNoteV1: SIN_CIFRA });
  });

  it("rejects extra keys, missing governance flags and broken invariants", () => {
    const invalid: unknown[] = [
      { ...CON_CIFRA, extra: true },
      { ...CON_CIFRA, provisional: false },
      { ...CON_CIFRA, excluidaDeComparativas: false },
      { ...CON_CIFRA, notaGlobalOrdinaria: true },
      { ...CON_CIFRA, valor: 75 },
      { ...CON_CIFRA, topeAplicado: false },
      { ...CON_CIFRA, completitud: "parcial" },
      { ...SIN_CIFRA, pesoEvaluado: 60 },
      { ...SIN_CIFRA, completitud: "completa" },
      { kind: "otra" },
      null,
    ];
    for (const value of invalid) {
      expect(() => parseOptionalPublishedPartialNoteV1({ partialNoteV1: value })).toThrow(
        "invalid_public_audit_published_partial_note_v1",
      );
    }
  });
});
