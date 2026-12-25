import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { findVocabularyViolations } from "../../test-support/published-vocabulary.js";
import { DimensionSummaryBlock } from "./dimension-summary-block.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";

const VERSION = "public-audit-security-dimension-v1";
const NOT_IN_GLOBAL = "No cuenta en la nota global todavía";
const PARTIAL = { policyVersion: VERSION, evaluation: "scored", score: 95, measured: 3, applicable: 6 } as const;
const normalized = (element: Element) => (element.textContent ?? "").replace(/\s+/gu, " ").trim();
const rowOf = (container: HTMLElement) =>
  [...container.querySelectorAll(".ds-dimension-summary__item")].find((item) => item.getAttribute("data-dimension") === "security") as HTMLElement;
const renderReport = (extra: object, base: object = publicAuditReportV2Fixture("complete")) =>
  rowOf(render(<PublicAuditReportView report={{ ...base, ...extra }} />).container);

describe("tarjeta «Seguridad» en «Notas por partes»", () => {
  afterEach(cleanup);

  it("informe sin el campo (bandera apagada o informe anterior): la fila sigue «Previsto»", () => {
    expect(normalized(renderReport({}))).toBe("Seguridad: Previsto");
  });

  it("«Medida» parcial: nota propia, comprobaciones resueltas, «Provisional» y aviso de que no cuenta", () => {
    const row = renderReport({ securityDimension: PARTIAL });
    expect(row.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Seguridad: 95 de 100");
    expect(row.getAttribute("data-state")).toBe("scored");
    for (const text of ["Medida", "Provisional", "3 de 6 comprobaciones resueltas.", NOT_IN_GLOBAL]) {
      expect(row.textContent).toContain(text);
    }
  });

  it("«Medida» completa: sin «Provisional» ni recuento", () => {
    const row = renderReport({ securityDimension: { ...PARTIAL, measured: 6 } });
    expect(row.textContent).toContain("Medida");
    expect(row.textContent).not.toContain("Provisional");
    expect(row.textContent).not.toContain("comprobaciones resueltas");
  });

  it("con menos de la mitad medida: «No evaluada» y «Nota provisional no disponible.», sin cifra", () => {
    const row = renderReport({ securityDimension: { ...PARTIAL, score: null, measured: 2 } });
    expect(normalized(row)).toBe("Seguridad: No evaluada Nota provisional no disponible.");
    expect(row.querySelector('[role="img"]')).toBeNull();
  });

  it("sin ninguna comprobación medida: «No evaluada»", () => {
    const row = renderReport({ securityDimension: { ...PARTIAL, evaluation: "not_evaluated", score: null, measured: 0 } });
    expect(row.textContent).toContain("No evaluada");
    expect(row.textContent).not.toMatch(/\d/u);
  });

  it("«No aplica» sin cifra", () => {
    const row = renderReport({
      securityDimension: { policyVersion: VERSION, evaluation: "not_applicable", score: null, measured: 0, applicable: 0 },
    });
    expect(normalized(row)).toBe("Seguridad: No aplica");
  });

  it("junto a las notas por partes publicadas, sin tocar las demás filas", () => {
    const base = reportWithScoreV3({
      score: 70,
      dimensions: { privacy: { status: "scored", score: 85 }, legal: { status: "scored", score: 40 }, performance: { status: "not_evaluated" } },
    });
    const { container } = render(<PublicAuditReportView report={{ ...base, securityDimension: PARTIAL }} />);
    expect(rowOf(container).textContent).toContain(NOT_IN_GLOBAL);
    expect(container.querySelector('[data-dimension="privacy"] [role="img"]')?.getAttribute("aria-label")).toBe("Privacidad: 85 de 100");
    expect(findVocabularyViolations(container.querySelector(".ds-dimension-summary")?.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
  });

  it("si la versión del informe ya cuenta Seguridad en la global, no aparece el aviso", () => {
    const { container } = render(<DimensionSummaryBlock security={{ kind: "measured", score: 95, measured: 3, applicable: 6, countsInGlobal: true }} />);
    expect(rowOf(container).textContent).toContain("Medida");
    expect(container.textContent).not.toContain(NOT_IN_GLOBAL);
  });
});
