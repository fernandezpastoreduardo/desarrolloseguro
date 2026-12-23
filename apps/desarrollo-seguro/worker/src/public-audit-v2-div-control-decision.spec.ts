import { describe, expect, it } from "vitest";
import { isDivRejectControlCandidate, type DivRejectControlFacts } from "./public-audit-v2-div-control-decision.js";

const VIEWPORT = { width: 1280, height: 800 };
const VISIBLE_MEASURE = { box: { x: 388, y: 571, width: 156, height: 46 }, opacity: 1, visibility: "visible", centerCovered: false };
const VALID: DivRejectControlFacts = {
  textEqualsLabel: true,
  interactiveAncestor: false,
  disabled: false,
  cookieContainer: true,
  containerVisible: true,
  measure: VISIBLE_MEASURE,
};

describe("isDivRejectControlCandidate", () => {
  it("accepts a visible DIV with the exact label inside a visible cookie container", () => {
    expect(isDivRejectControlCandidate(VALID, VIEWPORT)).toBe(true);
  });

  it.each<{ name: string; facts: Partial<DivRejectControlFacts> }>([
    { name: "texto de bloque suelto cuyo texto no es la etiqueta exacta", facts: { textEqualsLabel: false } },
    { name: "elemento dentro de un control interactivo (ya lo cubre el árbol AX)", facts: { interactiveAncestor: true } },
    { name: "control deshabilitado con aria-disabled", facts: { disabled: true } },
    { name: "texto fuera de cualquier contenedor de cookies", facts: { cookieContainer: false } },
    { name: "contenedor de cookies oculto", facts: { containerVisible: false } },
    { name: "elemento sin caja calculable", facts: { measure: null } },
    { name: "elemento oculto por CSS (visibility hidden)", facts: { measure: { ...VISIBLE_MEASURE, visibility: "hidden" } } },
    { name: "elemento con opacidad cero", facts: { measure: { ...VISIBLE_MEASURE, opacity: 0 } } },
    { name: "elemento tapado por otro en su centro", facts: { measure: { ...VISIBLE_MEASURE, centerCovered: true } } },
    { name: "elemento más pequeño que el objetivo mínimo", facts: { measure: { ...VISIBLE_MEASURE, box: { x: 10, y: 10, width: 12, height: 12 } } } },
    { name: "elemento fuera del viewport", facts: { measure: { ...VISIBLE_MEASURE, box: { x: 4000, y: 10, width: 156, height: 46 } } } },
  ])("rejects $name", ({ facts }) => {
    expect(isDivRejectControlCandidate({ ...VALID, ...facts }, VIEWPORT)).toBe(false);
  });

  it("rejects every candidate when the viewport is unknown (fail-closed)", () => {
    expect(isDivRejectControlCandidate(VALID, null)).toBe(false);
  });
});
