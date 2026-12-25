import { describe, expect, it } from "vitest";
import { cap39EligibleV4, legalPartialStateV4, type CapLoadV4, type LegalControlV4 } from "./public-audit-v4-evidence-rules.js";

const control = (overrides: Partial<LegalControlV4> = {}): LegalControlV4 => ({
  weight: 25, independent: true, measured: true, declaredByCmp: false, ...overrides,
});
const load = (overrides: Partial<CapLoadV4> = {}): CapLoadV4 => ({
  clean: true, passive: true, concordant: true, variant: false, ...overrides,
});

describe("dictamen 41 punto 6: legal parcial", () => {
  it("con 2 controles independientes medidos y 50 % del peso, legal se puntúa (límite incluido)", () => {
    const controls = [control(), control(), control({ measured: false }), control({ measured: false })];
    expect(legalPartialStateV4(controls, 70)).toEqual({ status: "scored", score: 70 });
  });

  it("con un solo control independiente medido no es parcial aunque pese el 60 %", () => {
    const controls = [control({ weight: 60 }), control({ weight: 40, measured: false })];
    expect(legalPartialStateV4(controls, 70)).toEqual({ status: "not_evaluated" });
  });

  it("con 2 controles medidos pero menos del 50 % del peso, no es parcial", () => {
    const controls = [control({ weight: 20 }), control({ weight: 20 }), control({ weight: 60, measured: false })];
    expect(legalPartialStateV4(controls, 70)).toEqual({ status: "not_evaluated" });
  });

  it("un CMP declarado no sustituye la observación: no cuenta como control medido", () => {
    const controls = [control(), control({ declaredByCmp: true }), control({ measured: false }), control({ measured: false })];
    expect(legalPartialStateV4(controls, 70)).toEqual({ status: "not_evaluated" });
  });

  it("un control no independiente no cuenta para el mínimo de dos", () => {
    const controls = [control(), control({ independent: false }), control({ measured: false }), control({ measured: false })];
    expect(legalPartialStateV4(controls, 70)).toEqual({ status: "not_evaluated" });
  });
});

describe("dictamen 41 punto 7: tope 39 con dos cargas concordantes", () => {
  it("dos cargas limpias, pasivas y concordantes bastan sin dependencia", () => {
    expect(cap39EligibleV4([load(), load()], null)).toBe(true);
  });

  it("una sola carga válida no basta", () => {
    expect(cap39EligibleV4([load()], null)).toBe(false);
  });

  it("una carga no concordante o no pasiva no cuenta", () => {
    expect(cap39EligibleV4([load(), load({ concordant: false })], null)).toBe(false);
    expect(cap39EligibleV4([load(), load({ passive: false })], null)).toBe(false);
  });

  it("con dependencia de viewport, dos cargas no bastan: hace falta una variante válida", () => {
    expect(cap39EligibleV4([load(), load()], "viewport")).toBe(false);
  });

  it("con dependencia y una variante válida, el tope se aplica", () => {
    expect(cap39EligibleV4([load(), load(), load({ variant: true })], "viewport")).toBe(true);
    expect(cap39EligibleV4([load(), load(), load({ variant: true, concordant: false })], "cmp")).toBe(false);
  });

  it("sin dependencia, una variante extra no es necesaria", () => {
    expect(cap39EligibleV4([load(), load()], null)).toBe(true);
  });
});
