import { describe, expect, it } from "vitest";
import { getCauseLabel } from "../public-audit-report-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { selectCoverage } from "./coverage-model.js";

const ASSISTED_ANALYSIS_PLAIN = "El análisis asistido no forma parte de esta versión del informe y no afecta a la nota.";

describe("causa propia de «Análisis asistido» omitido", () => {
  it("muestra su texto llano y nunca el de la captura", () => {
    expect(getCauseLabel("assisted_analysis_not_available")).toBe(ASSISTED_ANALYSIS_PLAIN);
  });

  it("un informe completo muestra ese texto en la etapa de análisis asistido omitida", () => {
    const report = {
      timeline: [{ stage: "luna_analysis", state: "skipped", causeCode: "assisted_analysis_not_available" }],
      coverage: { observedControlCount: 0, unobserved: [], essentialObservationStatus: "complete" },
      limitations: [],
      diagnostics: { limitations: [] },
    } as unknown as PublicAuditReport;

    const gap = selectCoverage(report).gaps.find(({ key }) => key === "stage:luna_analysis");
    expect(gap?.cause).toBe(ASSISTED_ANALYSIS_PLAIN);
  });

  it("los informes ya publicados con la causa antigua conservan su texto", () => {
    expect(getCauseLabel("capture_observation_incomplete")).toBe(
      "La observación de esta etapa no se completó: hay pasos que todavía no se han podido observar.",
    );
  });
});
