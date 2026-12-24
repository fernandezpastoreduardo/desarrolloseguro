import { describe, expect, it } from "vitest";
import { buildConsentStageModel } from "./consent-journey-stage-presenter.js";

// Dictamen 37, punto 3: «No concluyente» (ejecutada sin evidencia suficiente) lleva el texto común; «No aplica» no lo lleva.
const COMMON =
  "No ha sido posible completar esta comprobación con la información obtenida. No se dispone de evidencia suficiente para emitir una conclusión sobre los aspectos pendientes de evaluación.";

function model(status: string, motive: string) {
  return buildConsentStageModel({ policyVersion: "public-audit-published-report-v2", consentStage: { status, motive } } as never);
}

describe("presentador de la etapa de consentimiento (dictamen 37, punto 3)", () => {
  it("«No concluyente» C12: texto común primero y después el literal propio", () => {
    expect(model("indeterminate", "cookie_policy_located_unread")).toEqual({
      status: "indeterminate",
      label: "No concluyente",
      paragraphs: [
        COMMON,
        "Se localizó una referencia a la información sobre cookies del sitio, pero no fue posible acceder a su contenido.",
      ],
      motive: "cookie_policy_located_unread",
    });
  });

  it("«No aplica» A1 no lleva el texto común", () => {
    const result = model("not_applicable", "no_unexempt_cookies_two_loads");
    expect(result?.paragraphs).toEqual([
      "Durante las dos cargas independientes realizadas no se identificaron tecnologías sujetas a consentimiento ni mecanismos destinados a gestionarlo. Esta comprobación no resulta aplicable dentro del alcance del análisis realizado.",
    ]);
  });
});
