/** Tabla de casos de `public-audit-v2-single-score.md` §7: una fila, una prueba. */
import { describe, expect, it } from "vitest";
import {
  assessPublicAuditSingleScoreV1,
  PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1,
  PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V4,
  type PublicAuditSingleScoreCapV1,
  type PublicAuditSingleScoreControlIdV1,
  type PublicAuditSingleScoreControlV1,
  type PublicAuditSingleScoreInputV1,
} from "./public-audit-single-score-v1.js";

type Id = PublicAuditSingleScoreControlIdV1;
type Overrides = Partial<Record<Id, "passed" | "not_evaluated" | "not_applicable" | number>>;

/** Controles: por defecto superados (A1 y T1, no evaluados); un número es un fallo con esa resta. */
function controls(overrides: Overrides = {}): PublicAuditSingleScoreControlV1[] {
  return PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V4.map((controlId) => {
    const value = overrides[controlId] ?? (controlId === "A1" || controlId === "T1" ? "not_evaluated" : controlId === "L4" ? "not_applicable" : "passed");
    return typeof value === "number"
      ? { controlId, status: "failed", deduction: value }
      : { controlId, status: value, deduction: 0 };
  });
}

function assess(overrides: Overrides = {}, extra: Partial<PublicAuditSingleScoreInputV1> = {}) {
  return assessPublicAuditSingleScoreV1({
    essentialObservation: "complete",
    consentResolved: true,
    controls: controls(overrides),
    caps: [],
    ...extra,
  });
}

const all = (ids: readonly Id[], value: "not_evaluated" | "not_applicable"): Overrides =>
  Object.fromEntries(ids.map((id) => [id, value]));
const PRIVACY: Id[] = ["P1", "P2", "P3", "P4"];
const LEGAL: Id[] = ["L1", "L2", "L3"];
const SECURITY: Id[] = ["C1", "C2", "C3", "C4", "C5", "C6"];
const figures = (result: ReturnType<typeof assess>) =>
  (["privacy", "legal", "performance", "security"] as const).map((key) => {
    const dimension = result.dimensions[key];
    return dimension.status === "scored" ? dimension.score : dimension.status === "not_applicable" ? "na" : "ne";
  });
const cap = (reason: PublicAuditSingleScoreCapV1["reason"], findingRef: string) => ({ reason, findingRef });

describe("nota única «Metodología V3»", () => {
  it("N01: todo superado", () => {
    const result = assess();
    expect(figures(result)).toEqual([100, 100, 100, 100]);
    expect(result).toMatchObject({ score: 100, coverage: 100, provisional: false, appliedCap: null,
      resolvedChecks: 4, totalChecks: 4, reasonCode: null });
  });

  it("N02: redondeo único, mitad hacia arriba", () => {
    const result = assess({ P1: 50, R1: 10, C3: 20 });
    expect(figures(result)).toEqual([50, 100, 90, 80]);
    expect(result.score).toBe(78);
  });

  it("N03: Legal no evaluada renormaliza y es provisional", () => {
    const result = assess({ ...all(LEGAL, "not_evaluated"), P1: 20, C3: 20 });
    expect(figures(result)).toEqual([80, "ne", 100, 80]);
    expect(result).toMatchObject({ score: 83, coverage: 65, provisional: true, resolvedChecks: 3, totalChecks: 4 });
  });

  it("N04: «no aplica» sale del numerador y del denominador", () => {
    const result = assess({ ...all(LEGAL, "not_applicable"), P1: 20, R1: 40, C3: 20 });
    expect(figures(result)).toEqual([80, "na", 60, 80]);
    expect(result).toMatchObject({ score: 77, coverage: 100, provisional: false, totalChecks: 3 });
  });

  it("N05: por debajo del 50 % de cobertura no hay nota", () => {
    const result = assess({ ...all(LEGAL, "not_evaluated"), ...all(SECURITY, "not_evaluated"), R1: "not_evaluated", P1: 20 });
    expect(result).toMatchObject({ score: null, coverage: 35, provisional: false, reasonCode: "coverage_below_minimum" });
  });

  it("N06: Seguridad no aplica y Legal no evaluada", () => {
    const result = assess({ ...all(LEGAL, "not_evaluated"), ...all(SECURITY, "not_applicable"), P1: 20 });
    expect(result).toMatchObject({ score: 84, coverage: 56.25, provisional: true });
  });

  it("N07: los topes van después del redondeo y gana el más bajo", () => {
    const result = assess({ P1: 50, R1: 10, C3: 20 }, {
      caps: [cap("non_exempt_installation_visible_or_indeterminate", "b"), cap("no_notice_non_exempt_cookies", "a")],
    });
    expect(result.score).toBe(39);
    expect(result.appliedCap).toEqual({ maximum: 39, reason: "no_notice_non_exempt_cookies", findingRef: "a" });
  });

  it("N08: con 1 de 4 controles medidos y sin fallo, Privacidad no se evalúa", () => {
    const result = assess({ P2: "not_evaluated", P3: "not_evaluated", P4: "not_evaluated" });
    expect(result.dimensions.privacy).toEqual({ status: "not_evaluated" });
  });

  it("N09: un fallo acreditado evalúa Privacidad aunque solo haya 1 de 4", () => {
    const result = assess({ P1: 25, P2: "not_evaluated", P3: "not_evaluated", P4: "not_evaluated" });
    expect(result.dimensions.privacy).toEqual({ status: "scored", score: 75 });
  });

  it("N10: en Legal un fallo acreditado con un solo control no puntúa; su tope sí se aplica", () => {
    const result = assess({ L1: 25, L2: "not_evaluated", L3: "not_evaluated" }, {
      caps: [cap("non_exempt_installation_visible_or_indeterminate", "a")],
    });
    expect(result.dimensions.legal).toEqual({ status: "not_evaluated" });
    expect(result).toMatchObject({ score: 50, provisional: true });
  });

  it("N11: con el consentimiento sin resolver, Legal no se puntúa aunque haya fallo y 3 controles", () => {
    const result = assess({ L1: 25 }, { consentResolved: false });
    expect(result.dimensions.legal).toEqual({ status: "not_evaluated" });
    expect(result).toMatchObject({ score: 100, appliedCap: null, provisional: true });
  });

  it("N12: no respetar el rechazo resta aparte de las cookies previas", () => {
    expect(assess({ L1: 25, L2: 25 }).dimensions.legal).toEqual({ status: "scored", score: 50 });
  });

  it("N13: consentimiento «no aplica» con L1 y L3 superados", () => {
    const result = assess({ P2: "not_applicable", P3: "not_applicable", P4: "not_applicable", L2: "not_applicable" });
    expect(result.dimensions.legal).toEqual({ status: "scored", score: 100 });
    expect(result.dimensions.privacy).toEqual({ status: "scored", score: 100 });
  });

  it("N14: con 2 de 6 controles, Seguridad no se evalúa", () => {
    const result = assess({ ...all(["C3", "C4", "C5", "C6"], "not_evaluated") });
    expect(result.dimensions.security).toEqual({ status: "not_evaluated" });
  });

  it("N15: un fallo acreditado evalúa Seguridad", () => {
    const result = assess({ ...all(["C1", "C2", "C4", "C5", "C6"], "not_evaluated"), C3: 40 });
    expect(result.dimensions.security).toEqual({ status: "scored", score: 60 });
  });

  it("N16: observación incompleta con todo evaluado es provisional", () => {
    expect(assess({}, { essentialObservation: "incomplete" })).toMatchObject({ score: 100, provisional: true });
  });

  it("N17: observación fallida, sin nota", () => {
    const ids = [...PRIVACY, ...LEGAL, ...SECURITY, "R1" as const];
    const result = assess(all(ids, "not_evaluated"), { essentialObservation: "failed" });
    expect(result).toMatchObject({ score: null, coverage: 0, reasonCode: "essential_observation_failed" });
  });

  it("N18: rechazar exige pagar deja sin evaluar solo L2; Legal sigue la regla general (2 de 3)", () => {
    expect(PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V4).toHaveLength(17);
    const result = assess({ L2: "not_evaluated" });
    expect(result.dimensions.legal).toEqual({ status: "scored", score: 100 });
    expect(result).toMatchObject({ coverage: 100, provisional: false });
  });

  it("N19: un candidato pendiente por pago para rechazar deja provisional una global con todo evaluado", () => {
    const rows = controls({ L2: "not_evaluated" });
    const result = assess({}, { controls: rows.map((control) =>
      control.controlId === "L2" ? { ...control, observation: "consent_conditioned_to_paid_alternative" as const } : control) });
    expect(result).toMatchObject({ score: 100, coverage: 100, provisional: true });
  });

  it("Accesibilidad y Transparencia pesan cero", () => {
    expect(assess({ A1: 100, T1: 100 }).score).toBe(100);
  });

  it("la resta nunca deja la nota por debajo de cero", () => {
    expect(assess({ L1: 90, L2: 90 }).dimensions.legal).toEqual({ status: "scored", score: 0 });
  });

  it("rechaza listas incompletas, restas sin fallo y topes repetidos o desconocidos", () => {
    const base = { essentialObservation: "complete" as const, consentResolved: true, caps: [] };
    expect(() => assessPublicAuditSingleScoreV1({ ...base, controls: controls().slice(1) })).toThrow();
    expect(() => assessPublicAuditSingleScoreV1({ ...base,
      controls: controls().map((c) => (c.controlId === "P1" ? { ...c, deduction: 5 } : c)) })).toThrow();
    expect(() => assess({}, { caps: [{ reason: "otro" as never, findingRef: "a" }] })).toThrow();
  });
});

describe("«pagar o aceptar»: Privacidad se puntúa con lo observado antes de elegir", () => {
  type Status = PublicAuditSingleScoreControlV1["status"];
  /** Los controles de heraldo.es: P1 medido, rechazo sin probar y L2 pendiente del pago. */
  function paid(overrides: Partial<Record<Id, Status>> = {}, deductions: Partial<Record<Id, number>> = {}) {
    const statuses: Partial<Record<Id, Status>> = {
      P2: "not_evaluated", P3: "not_evaluated", P4: "not_evaluated", P5: "not_applicable",
      P6: "not_evaluated", P7: "not_evaluated", L2: "not_evaluated", L4: "not_applicable",
      A1: "not_evaluated", T1: "not_evaluated", ...overrides,
    };
    return assessPublicAuditSingleScoreV1({
      essentialObservation: "complete", consentResolved: true, caps: [],
      controls: PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1.map((controlId) => ({
        controlId, status: statuses[controlId] ?? "passed", deduction: deductions[controlId] ?? 0,
        ...(controlId === "L2" ? { observation: "consent_conditioned_to_paid_alternative" as const } : {}),
      })),
    });
  }

  it("sin nada que restar no hay nota de Privacidad y la global queda provisional", () => {
    const result = paid();
    expect(result.dimensions.privacy).toEqual({ status: "not_evaluated" });
    expect(result).toMatchObject({ coverage: 65, provisional: true });
  });

  it("con algo que restar da nota, cubre el peso y deja la global provisional", () => {
    const result = paid({ P6: "failed" }, { P6: 50 });
    expect(result.dimensions.privacy).toEqual({ status: "scored", score: 50 });
    expect(result).toMatchObject({ coverage: 100, provisional: true });
  });

  it("resta lo acreditado antes de elegir", () => {
    const result = paid({ P6: "failed", P7: "failed" }, { P6: 50, P7: 50 });
    expect(result.dimensions.privacy).toEqual({ status: "scored", score: 0 });
  });

  it("sin nada evaluado antes de elegir no hay nota de Privacidad", () => {
    expect(paid({ P1: "not_evaluated" }).dimensions.privacy).toEqual({ status: "not_evaluated" });
  });

  it("no cambia la lectura de los informes V3 ya publicados", () => {
    const result = assessPublicAuditSingleScoreV1({
      essentialObservation: "complete", consentResolved: true, caps: [],
      controls: controls({ P2: "not_evaluated", P3: "not_evaluated", P4: "not_evaluated", L2: "not_evaluated" })
        .map((control) => control.controlId === "L2"
          ? { ...control, observation: "consent_conditioned_to_paid_alternative" as const } : control),
    });
    expect(result.dimensions.privacy).toEqual({ status: "not_evaluated" });
  });
});
