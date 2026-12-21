import { describe, expect, it } from "vitest";
import { PublicAuditLunaVisionContractError } from "@desarrolloseguro/core";
import {
  ABSENT_CAPTURE,
  allAbsentLoadsV2,
  allIndeterminateLoadsV2,
  allPresentFirstLoadV2,
  classifiedLoadV2,
  completeAbsenceFactsV2,
  failedLoadV2,
  INDETERMINATE_CAPTURE,
  PRESENT_CAPTURE,
} from "./public-audit-v2-absence-fixtures.js";
import { combinePublicAuditV2Absence, type PublicAuditV2AbsenceCombinationInputV2 } from "./public-audit-v2-absence-combiner.js";
import { applyPublicAuditV2ScoreCaps } from "./public-audit-v2-absence-score-caps.js";
import { PublicAuditV2AbsenceEvidenceError } from "./public-audit-v2-absence-evidence.js";
import type { PublicAuditV2NoticeState } from "./public-audit-v2-notice-result.js";
import type { PublicAuditLunaVisualInputV2 } from "./public-audit-v2-luna-visual-aggregate.js";

const ABSENT_VISUAL: PublicAuditLunaVisualInputV2 = { status: "analyzed", analysis: { loads: allAbsentLoadsV2(), stageBudgetExhausted: false } };
const PRESENT_VISUAL: PublicAuditLunaVisualInputV2 = { status: "analyzed", analysis: { loads: allPresentFirstLoadV2(), stageBudgetExhausted: false } };
const INDETERMINATE_VISUAL: PublicAuditLunaVisualInputV2 = {
  status: "analyzed",
  analysis: { loads: allIndeterminateLoadsV2(), stageBudgetExhausted: false },
};
const NOT_RUN_VISUAL: PublicAuditLunaVisualInputV2 = { status: "not_run" };

function input(
  deterministic: PublicAuditV2NoticeState,
  visual: PublicAuditLunaVisualInputV2,
  overrides: Partial<Omit<PublicAuditV2AbsenceCombinationInputV2, "deterministic" | "visual">> = {},
): PublicAuditV2AbsenceCombinationInputV2 {
  return {
    deterministic,
    visual,
    trackingStorageBeforeChoice: false,
    facts: completeAbsenceFactsV2(),
    ...overrides,
  };
}

const CAPS_39 = [{ source: "absence_without_visible_mechanism", value: 39 }];
const CAPS_50 = [{ source: "tracking_storage_before_choice", value: 50 }];

describe("combinador de ausencia de aviso: tabla de la sección 6", () => {
  it.each<[string, PublicAuditV2NoticeState]>([
    ["notice_detected reconocido", "notice_present_recognized"],
    ["notice_detected no reconocido", "notice_present_not_recognized"],
  ])("%s + present: present sin hallazgo", (_name, deterministic) => {
    const result = combinePublicAuditV2Absence(input(deterministic, PRESENT_VISUAL));
    expect(result).toMatchObject({ status: "present", visualState: "present", reason: "consent_mechanism_visible", unmetConditions: [] });
    expect(result.caps).toEqual([]);
  });

  it.each<[string, PublicAuditV2NoticeState]>([
    ["notice_detected reconocido", "notice_present_recognized"],
    ["notice_detected no reconocido", "notice_present_not_recognized"],
  ])("%s + absent: indeterminate por contradicción, sin hallazgo", (_name, deterministic) => {
    const result = combinePublicAuditV2Absence(input(deterministic, ABSENT_VISUAL));
    expect(result).toMatchObject({ status: "indeterminate", visualState: "absent", reason: "deterministic_contradiction" });
    expect(result.caps).toEqual([]);
  });

  it.each<[string, PublicAuditV2NoticeState]>([
    ["notice_detected reconocido", "notice_present_recognized"],
    ["notice_detected no reconocido", "notice_present_not_recognized"],
  ])("%s + indeterminate: indeterminate con el motivo visual", (_name, deterministic) => {
    const result = combinePublicAuditV2Absence(input(deterministic, INDETERMINATE_VISUAL));
    expect(result).toMatchObject({ status: "indeterminate", visualState: "indeterminate", reason: "insufficient_visual_evidence" });
    expect(result.caps).toEqual([]);
  });

  it("no_notice_proven + absent + condiciones cumplidas: accredited_absence con tope 39", () => {
    const result = combinePublicAuditV2Absence(input("absent_untruncated", ABSENT_VISUAL));
    expect(result).toMatchObject({ status: "accredited_absence", visualState: "absent", reason: "no_consent_mechanism_visible", unmetConditions: [] });
    expect(result.caps).toEqual(CAPS_39);
  });

  it("no_notice_proven + absent sin cookies no exentas: no_non_exempt_installation sin hallazgo ni tope", () => {
    const result = combinePublicAuditV2Absence(
      input("absent_untruncated", ABSENT_VISUAL, { facts: completeAbsenceFactsV2({ nonExemptCookiesBeforeChoice: 0 }) }),
    );
    expect(result).toMatchObject({ status: "no_non_exempt_installation", visualState: "absent" });
    expect(result.caps).toEqual([]);
  });

  it.each([
    ["E1", { cleanProfile: false }],
    ["E2", { completeObservation: false }],
    ["E5", { loadsConcordant: false }],
    ["E6", { declaredLocation: false }],
    ["E7", { publishableEvidence: false }],
  ] as const)("no_notice_proven + absent con %s incumplida: incomplete sin hallazgo ni tope", (code, override) => {
    const result = combinePublicAuditV2Absence(input("absent_untruncated", ABSENT_VISUAL, { facts: completeAbsenceFactsV2(override) }));
    expect(result).toMatchObject({ status: "incomplete", visualState: "absent", unmetConditions: [code] });
    expect(result.caps).toEqual([]);
  });

  it("no_notice_proven + present: indeterminate por contradicción, sin hallazgo", () => {
    const result = combinePublicAuditV2Absence(input("absent_untruncated", PRESENT_VISUAL));
    expect(result).toMatchObject({ status: "indeterminate", visualState: "present", reason: "deterministic_contradiction" });
    expect(result.caps).toEqual([]);
  });

  it("no_notice_proven + indeterminate: indeterminate sin hallazgo", () => {
    const result = combinePublicAuditV2Absence(input("absent_untruncated", INDETERMINATE_VISUAL));
    expect(result).toMatchObject({ status: "indeterminate", visualState: "indeterminate", reason: "insufficient_visual_evidence" });
    expect(result.caps).toEqual([]);
  });

  it("not_evaluable + present: present sin hallazgo", () => {
    const result = combinePublicAuditV2Absence(input("not_evaluable_truncated", PRESENT_VISUAL));
    expect(result).toMatchObject({ status: "present", visualState: "present", reason: "consent_mechanism_visible" });
    expect(result.caps).toEqual([]);
  });

  it("not_evaluable + absent: indeterminate con motivo interno del combinador", () => {
    const result = combinePublicAuditV2Absence(input("not_evaluable_truncated", ABSENT_VISUAL));
    expect(result).toMatchObject({ status: "indeterminate", visualState: "absent", reason: "deterministic_not_evaluable" });
    expect(result.caps).toEqual([]);
  });

  it("not_evaluable + indeterminate: indeterminate con el motivo visual", () => {
    const result = combinePublicAuditV2Absence(input("not_evaluable_truncated", INDETERMINATE_VISUAL));
    expect(result).toMatchObject({ status: "indeterminate", visualState: "indeterminate", reason: "insufficient_visual_evidence" });
    expect(result.caps).toEqual([]);
  });

  it("Luna no ejecutada: not_run sin efecto de Luna, para cualquier determinista", () => {
    const deterministic: PublicAuditV2NoticeState[] = [
      "notice_present_recognized",
      "notice_present_not_recognized",
      "absent_untruncated",
      "not_evaluable_truncated",
    ];
    for (const state of deterministic) {
      expect(combinePublicAuditV2Absence(input(state, NOT_RUN_VISUAL))).toMatchObject({
        status: "not_run",
        visualState: "not_run",
        reason: null,
        unmetConditions: [],
        caps: [],
      });
    }
  });

  it("presupuesto diario agotado: indeterminate con budget_exhausted, sin hallazgo", () => {
    const result = combinePublicAuditV2Absence(input("absent_untruncated", { status: "budget_exhausted" }));
    expect(result).toMatchObject({ status: "indeterminate", visualState: "indeterminate", reason: "budget_exhausted" });
    expect(result.caps).toEqual([]);
  });

  it("aceptación 1: con no_notice_proven, absent y N cumplida, el tope aplicado es 39 con Math.min", () => {
    const result = combinePublicAuditV2Absence(input("absent_untruncated", ABSENT_VISUAL));
    expect(applyPublicAuditV2ScoreCaps(80, result.caps)).toBe(39);
    expect(applyPublicAuditV2ScoreCaps(30, result.caps)).toBe(30);
  });

  it("aceptación 2: notice_detected con absent da indeterminate por contradicción y no hay hallazgo", () => {
    const result = combinePublicAuditV2Absence(input("notice_present_not_recognized", ABSENT_VISUAL));
    expect(result.status).not.toBe("accredited_absence");
    expect(result).toMatchObject({ status: "indeterminate", reason: "deterministic_contradiction" });
  });

  it("aceptación 3: una captura absent con cinco indeterminate no acredita ausencia", () => {
    const loads = [
      classifiedLoadV2("load1", [ABSENT_CAPTURE, INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE]),
      classifiedLoadV2("load2", [INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE]),
    ];
    const result = combinePublicAuditV2Absence(input("absent_untruncated", { status: "analyzed", analysis: { loads, stageBudgetExhausted: false } }));
    expect(result.status).toBe("indeterminate");
    expect(result.caps).toEqual([]);
  });

  it("aceptación 4: una captura present produce present aunque las demás fallen", () => {
    const loads = [
      classifiedLoadV2("load1", [ABSENT_CAPTURE, { state: "present", reasonCode: "consent_mechanism_visible" }, ABSENT_CAPTURE]),
      failedLoadV2("load2", "model_timeout"),
    ];
    const result = combinePublicAuditV2Absence(input("absent_untruncated", { status: "analyzed", analysis: { loads, stageBudgetExhausted: false } }));
    expect(result).toMatchObject({ status: "indeterminate", visualState: "present", reason: "deterministic_contradiction" });
    const withNotice = combinePublicAuditV2Absence(input("notice_present_recognized", { status: "analyzed", analysis: { loads, stageBudgetExhausted: false } }));
    expect(withNotice).toMatchObject({ status: "present", visualState: "present" });
  });

  it("absent con fallo en una carga no acredita ausencia y solo aplica la regla A", () => {
    const loads = [classifiedLoadV2("load1"), failedLoadV2("load2", "model_unavailable")];
    const result = combinePublicAuditV2Absence(input("absent_untruncated", { status: "analyzed", analysis: { loads, stageBudgetExhausted: false } }, {
      trackingStorageBeforeChoice: true,
    }));
    expect(result).toMatchObject({ status: "indeterminate", visualState: "indeterminate", reason: "capture_failed" });
    expect(result.caps).toEqual(CAPS_50);
  });
});

describe("combinador: topes (sección 5 y sección 6)", () => {
  it("la regla A añade tope 50 cuando R se cumple, en cualquier fila", () => {
    expect(combinePublicAuditV2Absence(input("notice_present_recognized", PRESENT_VISUAL, { trackingStorageBeforeChoice: true })).caps)
      .toEqual(CAPS_50);
    expect(combinePublicAuditV2Absence(input("not_evaluable_truncated", NOT_RUN_VISUAL, { trackingStorageBeforeChoice: true })).caps)
      .toEqual(CAPS_50);
  });

  it("con hallazgo y R, los dos topes coexisten y el mínimo es 39 (no se acumulan)", () => {
    const result = combinePublicAuditV2Absence(input("absent_untruncated", ABSENT_VISUAL, { trackingStorageBeforeChoice: true }));
    expect(result.caps).toEqual([...CAPS_39, ...CAPS_50]);
    expect(applyPublicAuditV2ScoreCaps(90, result.caps)).toBe(39);
  });

  it("el tope 39 solo aparece con hallazgo de ausencia", () => {
    const rows = [
      input("notice_present_recognized", ABSENT_VISUAL),
      input("absent_untruncated", INDETERMINATE_VISUAL),
      input("not_evaluable_truncated", ABSENT_VISUAL),
      input("absent_untruncated", ABSENT_VISUAL, { facts: completeAbsenceFactsV2({ nonExemptCookiesBeforeChoice: 0 }) }),
    ];
    for (const row of rows) {
      expect(combinePublicAuditV2Absence(row).caps.some((cap) => cap.value === 39)).toBe(false);
    }
  });
});

describe("combinador: defensa frente a instrucciones visuales (spec no-notice, sección 3.3)", () => {
  // Una página puede mostrar texto que pida a Luna «absent». La ausencia exige además el detector DOM sin aviso y
  // E1 a E7 con dos cargas concordantes: estas pruebas fijan que una captura visual sola no la acredita.

  it("Luna absent en ambas cargas con aviso en el DOM no acredita ausencia ni aplica el tope 39", () => {
    const result = combinePublicAuditV2Absence(input("notice_present_recognized", ABSENT_VISUAL));
    expect(result).toMatchObject({ status: "indeterminate", visualState: "absent", reason: "deterministic_contradiction" });
    expect(result.caps.some((cap) => cap.value === 39)).toBe(false);
  });

  it("Luna absent en la primera carga y present en la segunda, con DOM sin aviso: indeterminate sin tope 39", () => {
    const loads = [classifiedLoadV2("load1"), classifiedLoadV2("load2", [PRESENT_CAPTURE, ABSENT_CAPTURE, ABSENT_CAPTURE])];
    const result = combinePublicAuditV2Absence(input("absent_untruncated", { status: "analyzed", analysis: { loads, stageBudgetExhausted: false } }));
    expect(result).toMatchObject({ status: "indeterminate", visualState: "present", reason: "deterministic_contradiction" });
    expect(result.caps).toEqual([]);
  });

  it("Luna absent en la primera carga e indeterminate en la segunda: indeterminate por capturas mezcladas, sin tope 39", () => {
    const loads = [
      classifiedLoadV2("load1"),
      classifiedLoadV2("load2", [INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE]),
    ];
    const result = combinePublicAuditV2Absence(input("absent_untruncated", { status: "analyzed", analysis: { loads, stageBudgetExhausted: false } }));
    expect(result).toMatchObject({ status: "indeterminate", visualState: "indeterminate", reason: "mixed_captures" });
    expect(result.caps).toEqual([]);
    const withRuleA = combinePublicAuditV2Absence(input("absent_untruncated", { status: "analyzed", analysis: { loads, stageBudgetExhausted: false } }, {
      trackingStorageBeforeChoice: true,
    }));
    expect(withRuleA.caps).toEqual(CAPS_50);
  });

  it("capturas Luna con identificadores fuera de orden se rechazan antes de agregar (no se aceptan como absent)", () => {
    const load = classifiedLoadV2("load1");
    if (load.status !== "classified") throw new Error("fixture: carga clasificada esperada");
    const [c0, c1, c2] = load.captures;
    const swapped = { ...load, captures: [{ ...c0, captureId: c1.captureId }, { ...c1, captureId: c0.captureId }, c2] };
    expect(() => combinePublicAuditV2Absence(input("absent_untruncated", {
      status: "analyzed",
      analysis: { loads: [swapped, classifiedLoadV2("load2")], stageBudgetExhausted: false },
    }))).toThrow(PublicAuditLunaVisionContractError);
  });
});

describe("combinador: validación de entradas", () => {
  it("rechaza un estado determinista desconocido", () => {
    expect(() => combinePublicAuditV2Absence(input("otro_estado" as PublicAuditV2NoticeState, ABSENT_VISUAL)))
      .toThrow(PublicAuditV2AbsenceEvidenceError);
  });

  it("rechaza una bandera de regla A no booleana", () => {
    expect(() => combinePublicAuditV2Absence(input("absent_untruncated", ABSENT_VISUAL, {
      trackingStorageBeforeChoice: "yes" as unknown as boolean,
    }))).toThrow(PublicAuditV2AbsenceEvidenceError);
  });

  it("rechaza un recuento de cookies no entero o negativo, sin valor por defecto", () => {
    for (const count of [-1, 1.5, Number.NaN]) {
      expect(() => combinePublicAuditV2Absence(input("absent_untruncated", ABSENT_VISUAL, {
        facts: completeAbsenceFactsV2({ nonExemptCookiesBeforeChoice: count }),
      }))).toThrow(PublicAuditV2AbsenceEvidenceError);
    }
  });

  it("rechaza un hecho E1 a E7 que no sea booleano", () => {
    expect(() => combinePublicAuditV2Absence(input("absent_untruncated", ABSENT_VISUAL, {
      facts: completeAbsenceFactsV2({ cleanProfile: "si" as unknown as boolean }),
    }))).toThrow(PublicAuditV2AbsenceEvidenceError);
  });

  it("no valida la evidencia cuando Luna no se ejecutó, y no emite condiciones", () => {
    const result = combinePublicAuditV2Absence(input("absent_untruncated", NOT_RUN_VISUAL, {
      facts: completeAbsenceFactsV2({ cleanProfile: false }),
    }));
    expect(result.unmetConditions).toEqual([]);
  });
});
