import { PUBLIC_AUDIT_V2_FAILURE_CATEGORIES, type PublicAuditV2FailureCategory } from "@desarrolloseguro/core/public-audit-v2-failure-category";
import { describe, expect, it } from "vitest";
import { explainFailure, FAILURE_COMMON_PHRASE, FAILURE_NO_REPORT_TEXT } from "./failure-explanation.js";

const GENERIC = "No se pudo determinar la causa del fallo de la observación. Esta comprobación no se ha podido evaluar.";
const COMMON = FAILURE_COMMON_PHRASE;
const APPROVED: Partial<Record<PublicAuditV2FailureCategory, string>> = {
  network_error: `No se pudo establecer la conexión con el servidor durante la observación. La comprobación no permite determinar si el sitio estaba disponible desde otra red. ${COMMON}`,
  timeout_probe: `No se pudo completar una de las comprobaciones dentro del tiempo previsto. La observación quedó incompleta. ${COMMON}`,
  timeout_model: `No se pudo completar una de las comprobaciones dentro del tiempo previsto. La observación quedó incompleta. ${COMMON}`,
  unprocessable_format: `La respuesta del sitio tenía un formato que no se pudo procesar en esta observación. ${COMMON}`,
  reproducible_block: `El acceso fue rechazado de forma reproducible durante la observación. ${COMMON}`,
  internal_failure: "La observación no pudo completarse por un problema técnico de DesarrolloSeguro. Esta comprobación no se ha podido evaluar.",
  timeout_page: "La página no terminó de responder dentro del tiempo previsto para esta observación. La comprobación quedó incompleta.",
  timeout_global: "No se pudo completar el trabajo dentro del tiempo máximo previsto. La observación quedó incompleta.",
  restricted_access: "Se observó una respuesta que impidió completar el acceso durante la observación. No se ha podido determinar si la causa procede del sitio, de su infraestructura o de la red utilizada.",
  own_egress_failure: "No se pudo completar la observación debido a un problema de la infraestructura de salida de DesarrolloSeguro.",
  undetermined_cause: GENERIC,
};
// Sin frase común repetida: internal_failure y own_egress_failure no la llevan, y los literales que ya la incluyen no la repiten.
const NO_COMMON_PHRASE: readonly PublicAuditV2FailureCategory[] = [
  "internal_failure", "own_egress_failure", "network_error", "timeout_probe", "timeout_model", "unprocessable_format", "reproducible_block",
];

describe("explainFailure", () => {
  it.each(PUBLIC_AUDIT_V2_FAILURE_CATEGORIES)("%s: literal aprobado o texto genérico", (category) => {
    expect(explainFailure(category).cause).toBe(APPROVED[category] ?? GENERIC);
  });

  it.each(PUBLIC_AUDIT_V2_FAILURE_CATEGORIES)("%s: frase común solo si el fallo impide concluir", (category) => {
    const expected = NO_COMMON_PHRASE.includes(category) ? null : FAILURE_COMMON_PHRASE;
    expect(explainFailure(category).commonPhrase).toBe(expected);
  });

  it("la frase común aparece una sola vez en el texto visible", () => {
    for (const category of PUBLIC_AUDIT_V2_FAILURE_CATEGORIES) {
      const { cause, commonPhrase } = explainFailure(category);
      const occurrences = [cause, commonPhrase].filter((text) => text?.includes(FAILURE_COMMON_PHRASE)).length;
      const expected = category === "internal_failure" || category === "own_egress_failure" ? 0 : 1;
      expect(occurrences, category).toBe(expected);
    }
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
