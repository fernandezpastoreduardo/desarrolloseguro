import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { allNotEvaluatedRow, ACCESSIBILITY_CASES, cleanRow, failedRow } from "./accessibility-fixtures.js";
import { reportWithAccessibility } from "./accessibility-report-fixture.js";
import { TRANSPARENCY_CASES } from "./transparency-fixtures.js";
import { VerdictBlock } from "./verdict-block.js";
import { selectVerdict } from "./verdict-presenter.js";

const NO_SCORE = "No puntúa en esta versión";
const INCOMPLETE = "Alguna comprobación quedó sin hacer";

function card(report: Parameters<typeof selectVerdict>[0], key: "accessibility" | "transparency") {
  const { container } = render(<VerdictBlock model={selectVerdict(report)} />);
  const item = container.querySelector(`[data-dimension="${key}"]`) as HTMLElement;
  return {
    state: item.querySelector(".ds-dimension-summary__state")?.textContent,
    result: [...item.querySelectorAll(".ds-dimension-summary__result")].map((line) => line.textContent),
    ring: item.querySelector(".ds-dimension-summary__ring"),
  };
}

describe("tarjetas de peso cero en «Notas por partes»", () => {
  afterEach(cleanup);

  it.each([
    ["sin incidencias", [cleanRow("mobile"), cleanRow("desktop")], ["Sin incidencias publicadas en 6 comprobaciones"]],
    ["con incidencias", ACCESSIBILITY_CASES.issues(), ["Incidencias en 4 de 6 comprobaciones"]],
    ["una comprobación sin hacer en un perfil", ACCESSIBILITY_CASES.noeval(), ["Incidencias en 1 de 6 comprobaciones", INCOMPLETE]],
    ["un perfil sin medir", [cleanRow("mobile"), failedRow("desktop")], ["Sin incidencias publicadas en 6 comprobaciones", INCOMPLETE]],
    ["nada evaluado", [allNotEvaluatedRow("mobile"), failedRow("desktop")], ["No se pudo comprobar"]],
  ])("Accesibilidad (%s): dice que no puntúa y qué salió, sin círculo discontinuo", (_name, rows, result) => {
    expect(card(reportWithAccessibility(rows), "accessibility")).toEqual({ state: NO_SCORE, result, ring: null });
  });

  it.each([
    ["con señales", TRANSPARENCY_CASES.full(), ["Detalle en su apartado", INCOMPLETE]],
    ["sin medir", TRANSPARENCY_CASES.none(), ["No se pudo comprobar lo suficiente"]],
  ])("Transparencia (%s): dice que no puntúa, sin círculo discontinuo", (_name, transparencyMeasurement, result) => {
    const report = { ...publicAuditReportV2Fixture(), transparencyMeasurement };
    expect(card(report, "transparency")).toEqual({ state: NO_SCORE, result, ring: null });
  });

  it("un informe guardado sin esas mediciones se abre igual que antes", () => {
    expect(card(publicAuditReportV2Fixture(), "accessibility").state).toBe("Próximamente");
    cleanup();
    expect(card(publicAuditReportV2Fixture(), "transparency").state).toBe("Previsto");
  });
});
