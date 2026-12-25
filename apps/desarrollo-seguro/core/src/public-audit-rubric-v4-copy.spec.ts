import { describe, expect, it } from "vitest";
import {
  NO_SCORE_COVERAGE_TEXT,
  PREVIOUS_METHODOLOGY_LABEL,
  PREVIOUS_METHODOLOGY_TEXT,
  PROVISIONAL_LABEL,
  PROVISIONAL_NOTE_TEXT,
  coverageText,
  methodologyLabelFor,
  CAP_TEXT_39,
  CAP_TEXT_50_INFORMATIVE,
} from "./public-audit-rubric-v4-copy.js";

describe("P7. Textos de la nota provisional (literales exactos)", () => {
  it("rótulo, texto y cobertura visible", () => {
    expect(PROVISIONAL_LABEL).toBe("Provisional");
    expect(PROVISIONAL_NOTE_TEXT).toBe("Nota calculada con las comprobaciones que se pudieron evaluar.");
    expect(coverageText(7, 9)).toBe("Cobertura: 7 de 9 comprobaciones resueltas.");
  });
});

describe("P3. Texto de «sin nota» por cobertura insuficiente (literal exacto)", () => {
  it("usa el literal del dictamen 40", () => {
    expect(NO_SCORE_COVERAGE_TEXT).toBe(
      "Sin nota. No se ha alcanzado la cobertura mínima necesaria para calcular una nota provisional.",
    );
  });
});

describe("P8. Etiqueta «Metodología anterior» sin recalcular", () => {
  it("un informe de la versión anterior se etiqueta; uno de la versión nueva no", () => {
    expect(PREVIOUS_METHODOLOGY_LABEL).toBe("Metodología anterior");
    expect(PREVIOUS_METHODOLOGY_TEXT).toBe(
      "Nota calculada con una versión anterior de la metodología de DesarrolloSeguro. No es directamente comparable con las notas obtenidas mediante la metodología actual.",
    );
    expect(methodologyLabelFor("public-audit-rubric-v3")).toBe(PREVIOUS_METHODOLOGY_LABEL);
    expect(methodologyLabelFor("public-audit-rubric-v4")).toBeNull();
  });

  it("una versión desconocida no recibe etiqueta silenciosamente: falla", () => {
    expect(() => methodologyLabelFor("public-audit-rubric-v9")).toThrow("public_audit_rubric_version_unknown");
  });
});

describe("B3. Textos de los topes 39 y 50 por hallazgo jurídico (literales exactos)", () => {
  it("tope 39 y tope 50 por deber de información", () => {
    expect(CAP_TEXT_39).toBe(
      "La evaluación global está limitada a un máximo de 39 sobre 100 por un hallazgo jurídico acreditado relacionado con la obtención del consentimiento previo, conforme a los criterios de evaluación de DesarrolloSeguro.",
    );
    expect(CAP_TEXT_50_INFORMATIVE).toBe(
      "La evaluación global está limitada a un máximo de 50 sobre 100 por un hallazgo jurídico acreditado relacionado con el deber de información, conforme a los criterios de evaluación de DesarrolloSeguro.",
    );
  });
});
