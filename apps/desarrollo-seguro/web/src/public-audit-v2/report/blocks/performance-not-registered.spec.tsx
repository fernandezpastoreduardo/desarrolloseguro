import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PERFORMANCE_PENDING_COPY } from "../../copy/performance-copy.js";
import { PERFORMANCE_CASES } from "./performance-fixtures.js";
import { reportWithPerformance } from "./performance-report-fixture.js";
import { PERFORMANCE_BLOCK_ORDER } from "./performance-presenter.js";
import { REPORT_BLOCKS, renderReportBlocks } from "../report-block-registry.js";

describe("bloque de rendimiento sin registrar (F1; lo registrará F1b con los textos aprobados)", () => {
  afterEach(cleanup);

  it("mientras existan textos pendientes de aprobación (PERFORMANCE_PENDING_COPY), el bloque no está en el registro", () => {
    expect(Object.keys(PERFORMANCE_PENDING_COPY).length).toBeGreaterThan(0);
    expect(REPORT_BLOCKS.map(({ id }) => id)).not.toContain("performance");
    expect(REPORT_BLOCKS.map(({ order }) => order)).not.toContain(PERFORMANCE_BLOCK_ORDER);
  });

  it("un informe con performanceMeasurements no pinta el bloque", () => {
    const report = reportWithPerformance(PERFORMANCE_CASES.both());
    const { container } = render(<>{renderReportBlocks(report)}</>);
    expect(container.querySelector("#performance")).toBeNull();
    expect(container.textContent).not.toContain("Cuánto tarda en cargar");
  });
});
