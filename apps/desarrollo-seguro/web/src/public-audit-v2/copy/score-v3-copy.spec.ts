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

  it("dictamen 40, B3: el tope distingue el origen jurídico del técnico", () => {
    expect(scoreCapSentence(39, "legal")).toBe("La evaluación global está limitada a un máximo de 39 sobre 100 por un hallazgo jurídico acreditado relacionado con la obtención del consentimiento previo, conforme a los criterios de evaluación de DesarrolloSeguro.");
    // El único tope jurídico de 50 que emite el motor es de consentimiento: conserva la frase anterior.
    expect(scoreCapSentence(50, "legal")).toBe("La metodología de DesarrolloSeguro limita esta nota a un máximo de 50 sobre 100 por un hallazgo acreditado que se detalla en este informe.");
    // El literal de deber de información queda guardado, sin cablear: hoy ningún hallazgo tiene ese origen.
    expect(SCORE_V3_COPY.capInformationDuty50).toBe("La evaluación global está limitada a un máximo de 50 sobre 100 por un hallazgo jurídico acreditado relacionado con el deber de información, conforme a los criterios de evaluación de DesarrolloSeguro.");
    expect(scoreCapSentence(50, "technical")).toBe("La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica acreditada, conforme a los criterios de evaluación de DesarrolloSeguro.");
  });

  it("sin origen acreditado en el informe conserva la frase neutra; y el texto del enlace", () => {
    expect(scoreCapSentence(39, null)).toBe("La metodología de DesarrolloSeguro limita esta nota a un máximo de 39 sobre 100 por un hallazgo acreditado que se detalla en este informe.");
    expect(scoreCapSentence(50, null)).toBe("La metodología de DesarrolloSeguro limita esta nota a un máximo de 50 sobre 100 por un hallazgo acreditado que se detalla en este informe.");
    expect(SCORE_V3_COPY.capFindingLink).toBe("Consultar el hallazgo que determina este límite.");
    expect(isScoreCapValue(39)).toBe(true);
    expect(isScoreCapValue(50)).toBe(true);
    expect(isScoreCapValue(45)).toBe(false);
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
