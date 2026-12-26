import { describe, expect, it } from "vitest";
import type { PublicAuditPublishedSingleScoreV1 } from "@desarrolloseguro/core";
import { countNotEvaluatedControls, selectDimensionMissing } from "./dimension-missing-presenter.js";

const reasons = (input: PublicAuditPublishedSingleScoreV1 | undefined) => selectDimensionMissing(input).map(({ reason }) => reason);

const score = (controls: object[], legal: string) => ({
  dimensions: { privacy: { status: "scored", score: 90 }, legal: { status: legal }, performance: { status: "scored", score: 90 } },
  controls,
}) as unknown as PublicAuditPublishedSingleScoreV1;

describe("selectDimensionMissing", () => {
  it("explica el pago para rechazar sin códigos internos", () => {
    const [text] = reasons(score([{ controlId: "L2", status: "not_evaluated", deduction: 0, observation: "consent_conditioned_to_paid_alternative" }], "not_evaluated"));
    expect(text).toContain("alternativa de pago para rechazar");
    expect(text).toContain("Cumplimiento legal");
    expect(text).not.toMatch(/L2|consent_conditioned/);
  });
  it("no inventa motivo ni habla de partes con nota", () => {
    expect(reasons(score([{ controlId: "L2", status: "not_evaluated", deduction: 0 }], "scored"))).toEqual([]);
    expect(reasons(undefined)).toEqual([]);
  });
});

describe("countNotEvaluatedControls", () => {
  it("cuenta las comprobaciones de la nota sin hacer, no las de peso cero", () => {
    const controls = ["P2", "L2", "L4", "A1", "T1"].map((controlId) => ({ controlId, status: "not_evaluated" }));
    expect(countNotEvaluatedControls(score([...controls, { controlId: "P1", status: "passed" }], "not_evaluated"))).toBe(3);
    expect(countNotEvaluatedControls(undefined)).toBe(0);
  });
  it("nombra la comprobación del rechazo en el primer paso", () => {
    const [text] = reasons(score([{ controlId: "L4", status: "not_evaluated" }], "not_evaluated"));
    expect(text).toContain("cómo rechazar en el primer paso");
  });
});

describe("«pagar o aceptar» con nota de Privacidad", () => {
  const controls = [
    { controlId: "P2", status: "not_evaluated" },
    { controlId: "L2", status: "not_evaluated", observation: "consent_conditioned_to_paid_alternative" },
  ];

  it("dice que el rechazo no se pudo probar, con el literal del dictamen 53 (punto 12)", () => {
    expect(reasons(score(controls, "scored"))).toEqual([
      "Privacidad: En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo comprobar el comportamiento posterior.",
    ]);
  });

  it("no lo dice si el rechazo de Privacidad no quedó sin probar", () => {
    expect(reasons(score([controls[1]!], "scored"))).toEqual([]);
  });
});

describe("«pagar o aceptar» sin nada que restar", () => {
  const unscored = {
    dimensions: { privacy: { status: "not_evaluated" }, legal: { status: "scored", score: 100 }, performance: { status: "scored", score: 90 } },
    controls: [
      { controlId: "P2", status: "not_evaluated" },
      { controlId: "L2", status: "not_evaluated", observation: "consent_conditioned_to_paid_alternative" },
    ],
  } as unknown as PublicAuditPublishedSingleScoreV1;

  it("arriba conserva la frase de la primera pantalla", () => {
    expect(selectDimensionMissing(unscored).map(({ headline }) => headline)).toEqual(["Falta la parte de Privacidad: no pudimos comprobar qué ocurre después de rechazar."]);
  });

  it("dice «Sin nota» y que el rechazo no se pudo probar", () => {
    expect(reasons(unscored)).toEqual([
      "Privacidad: Sin nota. En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo probar el rechazo.",
    ]);
  });
});

describe("frase de la primera pantalla (RS-2)", () => {
  const rejectOnly = "Falta la parte de Cumplimiento legal: no pudimos comprobar qué ocurre después de rechazar.";
  const headlines = (controls: object[]) => selectDimensionMissing(score(controls, "not_evaluated")).map(({ headline }) => headline);
  const missing = (controlId: string, observation?: string) => ({ controlId, status: "not_evaluated", deduction: 0, observation });

  it("sale cuando todo lo que faltó es probar el rechazo", () => {
    expect(headlines([missing("L2")])).toEqual([rejectOnly]);
  });

  it.each([
    ["otra comprobación", [missing("L2"), missing("L4")]],
    ["la alternativa de pago", [missing("L2", "consent_conditioned_to_paid_alternative")]],
  ])("con %s usa la frase completa, sin reescribirla", (_case, controls) => {
    const [entry] = selectDimensionMissing(score(controls, "not_evaluated"));
    expect(entry!.headline).toBe(entry!.reason);
  });
});
