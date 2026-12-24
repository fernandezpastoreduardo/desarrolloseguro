import { describe, expect, it } from "vitest";
import { resolvePublicAuditPartialNoteV1ForReport } from "./public-audit-v2-partial-note-v1.js";

const DIMENSIONS = {
  privacy: { status: "scored", score: 80 },
  legal: { status: "scored", score: 60 },
  performance: { status: "scored", score: 100 },
} as const;

describe("resolvePublicAuditPartialNoteV1ForReport", () => {
  it("is absent with the V3 option off, or with the partial-note flag off (report unchanged)", () => {
    expect(resolvePublicAuditPartialNoteV1ForReport(undefined)).toBeUndefined();
    expect(resolvePublicAuditPartialNoteV1ForReport({ enabled: false })).toBeUndefined();
    expect(resolvePublicAuditPartialNoteV1ForReport({ enabled: true, publishDimensions: false })).toBeUndefined();
    expect(resolvePublicAuditPartialNoteV1ForReport({ enabled: true, partialNoteV1: false })).toBeUndefined();
  });

  it("computes the note from the V3 dimensions with weights 45/45/10 when the source is present", () => {
    const result = resolvePublicAuditPartialNoteV1ForReport({
      enabled: true,
      partialNoteV1: true,
      source: { dimensions: DIMENSIONS } as never,
    });
    // (45·80 + 45·60 + 10·100) / 100 = 73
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

  it("without a source (observation not complete) gives no figure from non-evaluated dimensions, never 0", () => {
    expect(resolvePublicAuditPartialNoteV1ForReport({ enabled: true, partialNoteV1: true })).toEqual({
      kind: "sin_cifra",
      pesoEvaluado: 0,
      pesoPerfil: 100,
      provisional: true,
      completitud: "parcial",
      excluidaDeRankings: true,
      excluidaDeComparativas: true,
      notaGlobalOrdinaria: false,
    });
  });
});
