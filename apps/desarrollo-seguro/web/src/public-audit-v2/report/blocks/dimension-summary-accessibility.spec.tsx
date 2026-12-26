import { cleanup, render, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DimensionSummaryBlock } from "./dimension-summary-block.js";
import {
  DIMENSION_SUMMARY_ITEMS,
  resolveAccessibilityCardState,
  resolveDimensionRowState,
  type AccessibilityMeasurementInput,
} from "./dimension-summary-model.js";

const accessibilityItem = DIMENSION_SUMMARY_ITEMS.find((item) => item.key === "accessibility")!;

const row = (profile: "mobile" | "desktop", status: AccessibilityMeasurementInput["status"]): AccessibilityMeasurementInput =>
  ({ profile, status });

describe("tarjeta «Accesibilidad» del resumen «Notas por partes»", () => {
  afterEach(cleanup);

  it("sin mediciones en el informe (informe anterior, bandera apagada) no hay estado: la fila conserva «Próximamente»", () => {
    expect(resolveAccessibilityCardState(undefined)).toBeUndefined();
    expect(resolveAccessibilityCardState(null)).toBeUndefined();
    expect(resolveAccessibilityCardState([])).toBeUndefined();
  });

  it("con los dos perfiles medidos es «Medida»", () => {
    expect(resolveAccessibilityCardState([row("mobile", "measured"), row("desktop", "measured")])).toBe("measured");
  });

  it("con un perfil medido y otro no es «Incompleto», como el bloque (M2); sin medición o sin un perfil, «No evaluada»", () => {
    expect(resolveAccessibilityCardState([row("mobile", "measured"), row("desktop", "not_measured_failed")])).toBe("incomplete");
    expect(resolveAccessibilityCardState([row("mobile", "not_measured_failed"), row("desktop", "not_measured_failed")])).toBe("not_evaluated");
    expect(resolveAccessibilityCardState([row("mobile", "measured")])).toBe("not_evaluated");
  });

  it("la fila de accesibilidad toma el estado de la tarjeta y nunca una cifra", () => {
    expect(resolveDimensionRowState(accessibilityItem, null, "measured")).toEqual({ kind: "measured" });
    expect(resolveDimensionRowState(accessibilityItem, null, "not_evaluated")).toEqual({ kind: "not_evaluated" });
    expect(resolveDimensionRowState(accessibilityItem, null, "not_applicable")).toEqual({ kind: "not_applicable" });
  });

  it("sin el dato de accesibilidad conserva «Próximamente» (UI-22)", () => {
    expect(resolveDimensionRowState(accessibilityItem, null)).toEqual({ kind: "soon" });
  });

  it("el bloque pinta «Medida», «No evaluada» o «No aplica» sin número ni anillo de nota", () => {
    const cases = [
      ["measured", "Medida"],
      ["not_evaluated", "No evaluada"],
      ["incomplete", "Incompleto"],
      ["not_applicable", "No aplica"],
    ] as const;
    for (const [state, label] of cases) {
      const { container, unmount } = render(<DimensionSummaryBlock accessibility={state} />);
      const item = container.querySelector('[data-dimension="accessibility"]') as HTMLElement;
      expect(item.querySelector(".ds-dimension-summary__state")?.textContent).toBe(label);
      expect(within(item).queryByRole("img")).toBeNull();
      expect(item.textContent ?? "").not.toMatch(/\d/u);
      expect(item.textContent ?? "").not.toMatch(/Accesibilidad: \d/u);
      unmount();
    }
  });

  it("sin la prop, el bloque mantiene «Próximamente» en Accesibilidad", () => {
    const { container } = render(<DimensionSummaryBlock />);
    const item = container.querySelector('[data-dimension="accessibility"]') as HTMLElement;
    expect(item.querySelector(".ds-dimension-summary__state")?.textContent).toBe("Próximamente");
  });
});
