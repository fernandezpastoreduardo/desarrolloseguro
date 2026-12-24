import { describe, expect, it } from "vitest";
import { SCORE_V3_COPY, isScoreCapValue, scoreCapSentence, scoreCoverageSentence } from "./score-v3-copy.js";

describe("Literales de la nota V3 (dictamen n.º 16)", () => {
  it("D6: etiqueta, texto breve y párrafos del plegable, exactos", () => {
    expect(SCORE_V3_COPY.provisionalLabel).toBe("Provisional");
    expect(SCORE_V3_COPY.provisionalShort).toBe("Nota calculada con las comprobaciones que se pudieron evaluar.");
    expect(SCORE_V3_COPY.provisionalExtended).toBe(
      "Esta nota se ha calculado a partir de las comprobaciones que han podido evaluarse durante el análisis. Algunas comprobaciones no han podido completarse o no disponen de información suficiente para emitir una conclusión. Los aspectos no evaluados no se consideran favorables ni desfavorables. La nota podrá variar cuando se disponga de información adicional o se realice un nuevo análisis.",
    );
    expect(SCORE_V3_COPY.provisionalWithCap).toBe(
      "La nota también incorpora las limitaciones de puntuación derivadas de los hallazgos acreditados en este informe. Su carácter provisional se debe exclusivamente a las comprobaciones que permanecen pendientes de resolución. Un informe provisional no invalida los hallazgos que hayan sido acreditados de manera independiente.",
    );
  });

  it("D3: topes 39 y 50 de origen técnico, con «por una deficiencia técnica acreditada», exactos", () => {
    expect(scoreCapSentence(39, "technical")).toBe("La metodología de DesarrolloSeguro limita esta nota a un máximo de 39 sobre 100 por una deficiencia técnica acreditada que se detalla en este informe.");
    expect(scoreCapSentence(50, "technical")).toBe("La metodología de DesarrolloSeguro limita esta nota a un máximo de 50 sobre 100 por una deficiencia técnica acreditada que se detalla en este informe.");
    expect(SCORE_V3_COPY.capFindingLink).toBe("Consultar el hallazgo que determina este límite.");
    expect(isScoreCapValue(39)).toBe(true);
    expect(isScoreCapValue(50)).toBe(true);
    expect(isScoreCapValue(45)).toBe(false);
  });

  it("D3: topes 39 y 50 de origen jurídico, con «por un hallazgo acreditado», exactos", () => {
    expect(scoreCapSentence(39, "legal")).toBe("La metodología de DesarrolloSeguro limita esta nota a un máximo de 39 sobre 100 por un hallazgo acreditado que se detalla en este informe.");
    expect(scoreCapSentence(50, "legal")).toBe("La metodología de DesarrolloSeguro limita esta nota a un máximo de 50 sobre 100 por un hallazgo acreditado que se detalla en este informe.");
  });

  it("D3: origen desconocido usa el literal jurídico (no inventa frase)", () => {
    expect(scoreCapSentence(39, "unknown")).toBe(scoreCapSentence(39, "legal"));
    expect(scoreCapSentence(50, "unknown")).toBe(scoreCapSentence(50, "legal"));
  });

  it("D3: el tope jurídico no lleva la frase técnica y el técnico no lleva la jurídica", () => {
    expect(scoreCapSentence(39, "legal")).not.toContain("deficiencia técnica");
    expect(scoreCapSentence(50, "technical")).not.toContain("por un hallazgo acreditado");
  });

  it("D1: cobertura «N de M comprobaciones resueltas.», con punto final y sin porcentaje", () => {
    expect(scoreCoverageSentence(17, 20)).toBe("17 de 20 comprobaciones resueltas.");
    expect(scoreCoverageSentence(20, 20)).not.toMatch(/%/u);
  });

  it("D4: «Metodología anterior» y su texto, exactos", () => {
    expect(SCORE_V3_COPY.previousMethodologyLabel).toBe("Metodología anterior");
    expect(SCORE_V3_COPY.previousMethodologyText).toBe(
      "Nota calculada con una versión anterior de la metodología de DesarrolloSeguro. No es directamente comparable con las notas obtenidas mediante la metodología actual.",
    );
  });

  it("D5: «Sin nota» y el respaldo genérico, exactos", () => {
    expect(SCORE_V3_COPY.noScoreLabel).toBe("Sin nota");
    expect(SCORE_V3_COPY.noScoreFallback).toBe(
      "No se dispone de resultados suficientes para calcular una nota mediante la metodología aplicable a este análisis.",
    );
  });
});
