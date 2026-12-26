import { describe, expect, it } from "vitest";
import { getCauseLabel } from "../public-audit-report-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { selectCoverage } from "./coverage-model.js";

const ASSISTED_ANALYSIS_PLAIN = "El análisis asistido no forma parte de esta versión del informe y no afecta a la nota.";

describe("causa propia de «Análisis asistido» omitido", () => {
  it("muestra su texto llano y nunca el de la captura", () => {
    expect(getCauseLabel("assisted_analysis_not_available")).toBe(ASSISTED_ANALYSIS_PLAIN);
  });

  it("un análisis asistido omitido consta como límite, con ese texto, y no como algo sin medir", () => {
    for (const causeCode of ["assisted_analysis_not_available", "capture_observation_incomplete"]) {
      const report = {
        timeline: [{ stage: "luna_analysis", state: "skipped", causeCode }],
        coverage: { observedControlCount: 0, unobserved: [], essentialObservationStatus: "complete" },
        limitations: [],
        diagnostics: { limitations: [] },
      } as unknown as PublicAuditReport;

      const coverage = selectCoverage(report);
      expect(coverage.gaps).toEqual([]);
      expect(coverage.limitations.map(({ label }) => label)).toEqual([ASSISTED_ANALYSIS_PLAIN]);
    }
  });

  it("los informes ya publicados con la causa antigua conservan su texto", () => {
    expect(getCauseLabel("capture_observation_incomplete")).toBe(
      "La observación de esta etapa no se completó: hay pasos que todavía no se han podido observar.",
    );
  });
});
