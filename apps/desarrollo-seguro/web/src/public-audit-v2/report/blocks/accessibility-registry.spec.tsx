import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { REPORT_BLOCKS, renderReportBlocks } from "../report-block-registry.js";
import { ACCESSIBILITY_CASES } from "./accessibility-fixtures.js";
import { ACCESSIBILITY_BLOCK_ORDER } from "./accessibility-presenter.js";
import { reportWithAccessibility } from "./accessibility-report-fixture.js";

describe("bloque de accesibilidad registrado", () => {
  afterEach(cleanup);

  it("está en el registro con el orden 110 de la spec §6.2, entre interés legítimo (80) y seguridad de la conexión (130)", () => {
    expect(ACCESSIBILITY_BLOCK_ORDER).toBe(110);
    const entry = REPORT_BLOCKS.find(({ id }) => id === "accessibility");
    expect(entry?.order).toBe(110);
    const byId = (id: string) => REPORT_BLOCKS.find((block) => block.id === id)?.order ?? 0;
    expect(byId("legitimate-interest")).toBeLessThan(110);
    expect(byId("measurements")).toBeGreaterThan(110);
  });

  it("un informe con accessibilityMeasurements pinta el bloque entre los vecinos, en su posición", () => {
    const { container } = render(<>{renderReportBlocks(reportWithAccessibility(ACCESSIBILITY_CASES.issues()))}</>);
    const ids = [...container.querySelectorAll("section[id]")].map((node) => node.id);
    expect(ids).toContain("accessibility");
    expect(ids).toContain("connection-security");
    expect(ids).toContain("data-flows");
    expect(ids.indexOf("accessibility")).toBeLessThan(ids.indexOf("connection-security"));
    expect(ids.indexOf("accessibility")).toBeGreaterThan(ids.indexOf("data-flows"));
  });

  it("sin accessibilityMeasurements, o con la lista vacía, el bloque no se pinta ni deja hueco", () => {
    for (const report of [publicAuditReportV2Fixture(), reportWithAccessibility([])]) {
      const { container } = render(<>{renderReportBlocks(report)}</>);
      expect(container.querySelector("#accessibility")).toBeNull();
      cleanup();
    }
  });
});
