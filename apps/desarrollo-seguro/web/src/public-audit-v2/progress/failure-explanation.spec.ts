import { PUBLIC_AUDIT_V2_FAILURE_CATEGORIES, type PublicAuditV2FailureCategory } from "@desarrolloseguro/core/public-audit-v2-failure-category";
import { describe, expect, it } from "vitest";
import { explainFailure, FAILURE_COMMON_PHRASE, FAILURE_NO_REPORT_TEXT } from "./failure-explanation.js";

const GENERIC = "No se pudo determinar la causa del fallo de la observación.";
const APPROVED: Partial<Record<PublicAuditV2FailureCategory, string>> = {
  network_error: "No se pudo resolver el nombre del servidor durante la observación. La comprobación no permite determinar si el dominio estaba disponible para otros usuarios o desde otra red.",
  timeout_page: "La página no terminó de responder dentro del tiempo previsto para esta observación. La comprobación quedó incompleta.",
  timeout_global: "No se pudo completar el trabajo dentro del tiempo máximo previsto. La observación quedó incompleta.",
  restricted_access: "Se observó una respuesta que impidió completar el acceso durante la observación. No se ha podido determinar si la causa procede del sitio, de su infraestructura o de la red utilizada.",
  own_egress_failure: "No se pudo completar la observación debido a un problema de la infraestructura de salida de DesarrolloSeguro.",
  undetermined_cause: GENERIC,
};
const NO_COMMON_PHRASE: readonly PublicAuditV2FailureCategory[] = ["internal_failure", "own_egress_failure"];

describe("explainFailure", () => {
  it.each(PUBLIC_AUDIT_V2_FAILURE_CATEGORIES)("%s: literal aprobado o texto genérico", (category) => {
    expect(explainFailure(category).cause).toBe(APPROVED[category] ?? GENERIC);
  });

  it.each(PUBLIC_AUDIT_V2_FAILURE_CATEGORIES)("%s: frase común solo si el fallo impide concluir", (category) => {
    const expected = NO_COMMON_PHRASE.includes(category) ? null : FAILURE_COMMON_PHRASE;
    expect(explainFailure(category).commonPhrase).toBe(expected);
  });

  it("categoría nula (trabajo anterior): causa genérica y frase común", () => {
    expect(explainFailure(null)).toEqual({ cause: GENERIC, commonPhrase: FAILURE_COMMON_PHRASE, noReport: FAILURE_NO_REPORT_TEXT });
  });

  it("usa los literales del dictamen y ninguna etiqueta prohibida", () => {
    expect(FAILURE_COMMON_PHRASE).toBe("El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.");
    expect(FAILURE_NO_REPORT_TEXT).toBe("De este intento no se emite informe ni nota.");
    for (const category of [null, ...PUBLIC_AUDIT_V2_FAILURE_CATEGORIES]) {
      expect(JSON.stringify(explainFailure(category))).not.toMatch(/Fallo interno|Error de red|cumple|incumple\b|vulnerable/iu);
    }
  });
});
