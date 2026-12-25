import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "./public-audit-report.js";
import { publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";

const ASSISTED_PLAIN = "El análisis asistido no forma parte de esta versión del informe y no afecta a la nota.";

/** Informe completo como lo publica el ensamblador V2 con Luna omitida por diseño. */
function completeReportWithLunaSkipped() {
  const base = publicAuditReportV2Fixture("complete") as unknown as Record<string, unknown>;
  const timeline = (base.timeline as Array<Record<string, unknown>>).map((stage) => stage.stage === "luna_analysis"
    ? { ...stage, state: "skipped", causeCode: "assisted_analysis_not_available", diagnosticCode: "assessment_incomplete" }
    : stage);
  const diagnostics = base.diagnostics as { policyVersion: string; diagnostics: unknown[]; limitations: unknown[] };
  return {
    ...base,
    timeline,
    diagnostics: {
      ...diagnostics,
      diagnostics: [...diagnostics.diagnostics,
        { stage: "luna_analysis", code: "assisted_analysis_not_available", effect: "stage_skipped" }],
    },
  } as never;
}

describe("evidencia: Luna omitida en un informe complete", () => {
  afterEach(cleanup);

  it("se muestra como «No ejecutada» con su causa llana, sin «Incompleta» ni «Falló»", () => {
    render(<PublicAuditReportView report={completeReportWithLunaSkipped()} />);

    const coverage = screen.getByRole("region", { name: "Qué pudimos comprobar y qué no" });
    expect(coverage).toHaveTextContent("Análisis asistido: No ejecutada");
    expect(coverage).toHaveTextContent(ASSISTED_PLAIN);
    expect(coverage).not.toHaveTextContent("Análisis asistido: Incompleta");
    expect(coverage).not.toHaveTextContent("Análisis asistido: Falló");
    expect(coverage).not.toHaveTextContent("La evaluación no pudo completarse");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Evaluación global: 92 de 100")).toBeInTheDocument();
    // Ningún rótulo de estado de fallo se asocia a «Análisis asistido» en todo el documento.
    const body = document.body.textContent ?? "";
    expect(body).not.toMatch(/Análisis asistido\s*:?\s*(Incompleta|Falló|No se completó)/u);
    expect(body).toContain("Análisis asistido");
    console.log("[EE1-run21] luna mentions:", (body.match(/Análisis asistido[^.]{0,60}/gu) ?? []).join(" | "));
  });
});
