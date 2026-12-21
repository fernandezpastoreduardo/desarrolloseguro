import { PublicAuditLunaVisionContractError } from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import {
  allAbsentLoadsV2,
  allIndeterminateLoadsV2,
  allPresentFirstLoadV2,
  ABSENT_CAPTURE,
  classifiedLoadV2,
  failedLoadV2,
  INDETERMINATE_CAPTURE,
  PRESENT_CAPTURE,
} from "./public-audit-v2-absence-fixtures.js";
import { aggregatePublicAuditLunaVisualV2 } from "./public-audit-v2-luna-visual-aggregate.js";

const analyzed = (loads: ReturnType<typeof allAbsentLoadsV2>, stageBudgetExhausted = false) => ({
  status: "analyzed" as const,
  analysis: { loads, stageBudgetExhausted },
});

describe("agregado visual de Luna (sección 5.2)", () => {
  it("no ejecutado y tope diario agotado no llaman a Luna y no producen absent", () => {
    expect(aggregatePublicAuditLunaVisualV2({ status: "not_run" })).toEqual({ state: "not_run" });
    expect(aggregatePublicAuditLunaVisualV2({ status: "budget_exhausted" })).toEqual({
      state: "indeterminate",
      reason: "budget_exhausted",
    });
  });

  it("seis capturas absent válidas dan absent con su motivo cerrado", () => {
    expect(aggregatePublicAuditLunaVisualV2(analyzed(allAbsentLoadsV2()))).toEqual({
      state: "absent",
      reason: "no_consent_mechanism_visible",
    });
  });

  it("aceptación 3: una sola captura absent con cinco indeterminate no produce absent", () => {
    const loads = [
      classifiedLoadV2("load1", [ABSENT_CAPTURE, INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE]),
      classifiedLoadV2("load2", [INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE]),
    ];
    expect(aggregatePublicAuditLunaVisualV2(analyzed(loads))).toEqual({
      state: "indeterminate",
      reason: "mixed_captures",
    });
  });

  it("aceptación 4: una captura present produce present aunque las demás fallen", () => {
    const loads = [
      classifiedLoadV2("load1", [ABSENT_CAPTURE, PRESENT_CAPTURE, ABSENT_CAPTURE]),
      failedLoadV2("load2", "model_unavailable"),
    ];
    expect(aggregatePublicAuditLunaVisualV2(analyzed(loads))).toEqual({
      state: "present",
      reason: "consent_mechanism_visible",
    });
  });

  it("el motivo de present es el de la primera captura present en orden", () => {
    const loads = [
      classifiedLoadV2("load1", [ABSENT_CAPTURE, { state: "present", reasonCode: "consent_settings_control_visible" }, PRESENT_CAPTURE]),
      classifiedLoadV2("load2", [PRESENT_CAPTURE, ABSENT_CAPTURE, ABSENT_CAPTURE]),
    ];
    expect(aggregatePublicAuditLunaVisualV2(analyzed(loads))).toEqual({
      state: "present",
      reason: "consent_settings_control_visible",
    });
  });

  it("aceptación 5: un fallo de llamada produce indeterminate con capture_failed y nunca absent, aunque la otra carga sea absent", () => {
    const loads = [classifiedLoadV2("load1"), failedLoadV2("load2", "invalid_response")];
    expect(aggregatePublicAuditLunaVisualV2(analyzed(loads))).toEqual({
      state: "indeterminate",
      reason: "capture_failed",
    });
  });

  it.each(["model_unavailable", "model_timeout", "refusal"] as const)(
    "un fallo %s en la primera carga no deja absent en la segunda",
    (failureCode) => {
      const loads = [failedLoadV2("load1", failureCode), classifiedLoadV2("load2")];
      expect(aggregatePublicAuditLunaVisualV2(analyzed(loads))).toEqual({
        state: "indeterminate",
        reason: "capture_failed",
      });
    },
  );

  it("presupuesto de etapa agotado con la primera carga absent da incomplete_capture_set", () => {
    expect(aggregatePublicAuditLunaVisualV2(analyzed([classifiedLoadV2("load1")], true))).toEqual({
      state: "indeterminate",
      reason: "incomplete_capture_set",
    });
  });

  it("con solo la primera carga (sin segunda evaluada) no se acredita absent", () => {
    expect(aggregatePublicAuditLunaVisualV2(analyzed([classifiedLoadV2("load1")]))).toEqual({
      state: "indeterminate",
      reason: "incomplete_capture_set",
    });
  });

  it("un fallo tiene prioridad sobre el conjunto incompleto por presupuesto", () => {
    expect(aggregatePublicAuditLunaVisualV2(analyzed([failedLoadV2("load1", "model_timeout")], true))).toEqual({
      state: "indeterminate",
      reason: "capture_failed",
    });
  });

  it("seis capturas indeterminadas sin absent dan el motivo de la captura indeterminada", () => {
    expect(aggregatePublicAuditLunaVisualV2(analyzed(allIndeterminateLoadsV2()))).toEqual({
      state: "indeterminate",
      reason: "insufficient_visual_evidence",
    });
  });

  it("un present en la primera carga prevalece sobre absent en la segunda", () => {
    expect(aggregatePublicAuditLunaVisualV2(analyzed(allPresentFirstLoadV2()))).toEqual({
      state: "present",
      reason: "consent_mechanism_visible",
    });
  });

  it("rechaza cargas fuera de orden o identificadores de captura desordenados", () => {
    expect(() => aggregatePublicAuditLunaVisualV2(analyzed([classifiedLoadV2("load2"), classifiedLoadV2("load1")])))
      .toThrow(PublicAuditLunaVisionContractError);
    const shuffled = classifiedLoadV2("load1");
    shuffled.captures.reverse();
    expect(() => aggregatePublicAuditLunaVisualV2(analyzed([shuffled, classifiedLoadV2("load2")])))
      .toThrow(PublicAuditLunaVisionContractError);
  });

  it("rechaza más de dos cargas", () => {
    expect(() => aggregatePublicAuditLunaVisualV2(analyzed([classifiedLoadV2("load1"), classifiedLoadV2("load2"), classifiedLoadV2("load1")])))
      .toThrow(PublicAuditLunaVisionContractError);
  });
});
