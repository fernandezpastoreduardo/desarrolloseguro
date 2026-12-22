import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PERFORMANCE_COPY, PERFORMANCE_APPROVED_COPY } from "../../copy/performance-copy.js";
import { publicAuditReportFixture, publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { parsePublicAuditReportResponse } from "../public-audit-report-parser.js";
import { REPORT_BLOCKS, renderReportBlocks } from "../report-block-registry.js";
import { PERFORMANCE_CASES } from "./performance-fixtures.js";
import { PERFORMANCE_BLOCK_ORDER } from "./performance-presenter.js";
import { reportWithPerformance } from "./performance-report-fixture.js";

describe("bloque de rendimiento registrado (F1b)", () => {
  afterEach(cleanup);

  it("está en el registro con orden 100", () => {
    const block = REPORT_BLOCKS.find(({ id }) => id === "performance");
    expect(block?.order).toBe(100);
    expect(PERFORMANCE_BLOCK_ORDER).toBe(100);
  });

  it("un informe con performanceMeasurements pinta el bloque entre «Qué hay detrás» (80) y las mediciones (130)", () => {
    const report = reportWithPerformance(PERFORMANCE_CASES.both());
    const { container } = render(<>{renderReportBlocks(report)}</>);
    expect(container.querySelector("#performance")).not.toBeNull();
    expect(container.textContent).toContain(PERFORMANCE_COPY.title);
    expect(container.textContent).toContain(PERFORMANCE_APPROVED_COPY.scaleNote);
    expect(container.textContent).toContain(PERFORMANCE_APPROVED_COPY.globalNote);
  });

  it("la nota de escala solo aparece cuando hay barras (con los dos perfiles medidos)", () => {
    const { container } = render(<>{renderReportBlocks(reportWithPerformance(PERFORMANCE_CASES.budget()))}</>);
    expect(container.querySelector("#performance")).not.toBeNull();
    expect(container.textContent).not.toContain(PERFORMANCE_APPROVED_COPY.scaleNote);
  });

  it("sin performanceMeasurements (V2 sin la clave, lista vacía o informe V1) no se pinta", () => {
    const v2 = publicAuditReportV2Fixture();
    expect(render(<>{renderReportBlocks(v2)}</>).container.querySelector("#performance")).toBeNull();
    cleanup();
    const empty = { ...v2, performanceMeasurements: [] };
    expect(render(<>{renderReportBlocks(empty)}</>).container.querySelector("#performance")).toBeNull();
    cleanup();
    const v1 = parsePublicAuditReportResponse(publicAuditReportFixture());
    expect(render(<>{renderReportBlocks(v1)}</>).container.querySelector("#performance")).toBeNull();
  });
});
