import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { bindReportBlock, REPORT_BLOCKS, renderReportBlocks } from "./report-block-registry.js";
import { parsePublicAuditReportResponse } from "./public-audit-report-parser.js";
import { publicAuditReportFixture, publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";

describe("registro de bloques del informe", () => {
  afterEach(cleanup);

  it("tiene ids únicos en kebab-case y órdenes únicos", () => {
    const ids = REPORT_BLOCKS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/u));
    const orders = REPORT_BLOCKS.map(({ order }) => order);
    expect(new Set(orders).size).toBe(orders.length);
  });

  it("pinta los bloques en un orden estable e independiente del orden de la lista", () => {
    const report = parsePublicAuditReportResponse(publicAuditReportFixture());
    const make = (id: string, order: number) => bindReportBlock<string>({
      id, order, select: () => id, Component: ({ model }) => <p data-block={model}>{model}</p>,
    });
    const shuffled = [make("c", 30), make("a", 10), make("b", 20)];
    const { container } = render(<>{renderReportBlocks(report, shuffled)}</>);
    expect([...container.querySelectorAll("[data-block]")].map((node) => node.textContent)).toEqual(["a", "b", "c"]);
  });

  it("no pinta un bloque cuando select devuelve null", () => {
    const report = parsePublicAuditReportResponse(publicAuditReportFixture());
    const absent = bindReportBlock<string>({ id: "absent", order: 1, select: () => null, Component: () => <p>no</p> });
    const present = bindReportBlock<string>({ id: "present", order: 2, select: () => "x", Component: () => <p>sí</p> });
    const { container } = render(<>{renderReportBlocks(report, [absent, present])}</>);
    expect(container.textContent).toBe("sí");
  });

  it("omite medición y estado del navegador cuando el informe no los trae", () => {
    const v1 = parsePublicAuditReportResponse(publicAuditReportFixture());
    const selected = REPORT_BLOCKS.filter((block) => block.render(v1) !== null).map(({ id }) => id);
    expect(selected).toEqual(["view-list", "timeline", "consent", "data", "findings", "sources", "coverage"]);
  });

  it("incluye mediciones y estado del navegador en un informe V2 con evidencia", () => {
    const selected = REPORT_BLOCKS.filter((block) => block.render(publicAuditReportV2Fixture("browser-state")) !== null).map(({ id }) => id);
    expect(selected).toContain("measurements");
    expect(selected).toContain("browser-state");
  });
});
