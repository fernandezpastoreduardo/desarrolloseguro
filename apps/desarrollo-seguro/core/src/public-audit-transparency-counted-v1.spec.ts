import { describe, expect, it } from "vitest";
import { publicAuditTransparencyCountedElsewhereV1 } from "./public-audit-transparency-counted-v1.js";
import {
  calculatePublicAuditTransparencyV1,
  PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1 as CODES,
  type PublicAuditTransparencySignalCodeV1,
  type PublicAuditTransparencySignalV1,
} from "./public-audit-transparency-v1.js";
import type { PublicAuditSingleScoreControlV1 } from "./public-audit-single-score-v1.js";

/* Un mismo hecho resta una vez en la nota global (spec de la nota v5, §4.1). */

function signals(detected: readonly PublicAuditTransparencySignalCodeV1[]): PublicAuditTransparencySignalV1[] {
  return CODES.map((code) => !detected.includes(code) ? { code, state: "not_detected" }
    : code === "TR-B1" ? { code, state: "detected", clicks: { accept: 1, reject: null, rejectOnFirstLayer: false } }
    : { code, state: "detected" });
}

const failed = (controlId: "L2" | "L4", deduction: number, observation?: PublicAuditSingleScoreControlV1["observation"]) =>
  ({ controlId, status: "failed" as const, deduction, ...(observation === undefined ? {} : { observation }) });
const counted = (controls: PublicAuditSingleScoreControlV1[], legalScored = true) =>
  [...publicAuditTransparencyCountedElsewhereV1({ legalScored, controls })].sort();

describe("publicAuditTransparencyCountedElsewhereV1", () => {
  it("sin rechazo en la primera capa, Legal ya cuenta TR-B1 y TR-B5", () => {
    expect(counted([failed("L4", 25)])).toEqual(["TR-B1", "TR-B5"]);
    expect(counted([failed("L4", 25, "reject_only_behind_configure")])).toEqual(["TR-B1", "TR-B5"]);
  });

  it("el seguimiento que sigue tras elegir es TR-B6, por L4 o por L2", () => {
    expect(counted([failed("L4", 25, "substitute_necessary_continued_tracking")])).toEqual(["TR-B6"]);
    expect(counted([failed("L2", 40), failed("L4", 0, "substitute_counted_in_l2")])).toEqual(["TR-B6"]);
  });

  it("con Cumplimiento legal sin puntuar, no se excluye nada", () => {
    expect(counted([failed("L4", 25), failed("L2", 40)], false)).toEqual([]);
  });

  it("un control que no resta no excluye", () => {
    expect(counted([{ controlId: "L4", status: "passed", deduction: 0 }, { controlId: "L2", status: "not_evaluated", deduction: 0 }])).toEqual([]);
  });
});

describe("calculatePublicAuditTransparencyV1 sin las señales ya contadas", () => {
  const elsewhere = new Set<PublicAuditTransparencySignalCodeV1>(["TR-B1", "TR-B5"]);

  it("TR-B1 cuenta una vez: la ficha la resta y la nota contada no", () => {
    expect(calculatePublicAuditTransparencyV1(signals(["TR-B1"])).score).toBe(75);
    const result = calculatePublicAuditTransparencyV1(signals(["TR-B1"]), elsewhere);
    expect(result).toMatchObject({ score: 100, applied: [] });
  });

  it("se recalcula con los techos, sin sumar puntos, y la cobertura no cambia", () => {
    const all = signals(["TR-B1", "TR-B2", "TR-B4"]);
    const full = calculatePublicAuditTransparencyV1(all);
    const result = calculatePublicAuditTransparencyV1(all, elsewhere);
    expect(result.score).toBe(60);
    expect(result.coverage).toEqual(full.coverage);
    expect(result.provisional).toBe(full.provisional);
  });

  it("excluir TR-B1 no hace reaparecer TR-B3, que era el mismo hecho", () => {
    expect(calculatePublicAuditTransparencyV1(signals(["TR-B1", "TR-B3"]), elsewhere)).toMatchObject({ score: 100, applied: [] });
  });
});
