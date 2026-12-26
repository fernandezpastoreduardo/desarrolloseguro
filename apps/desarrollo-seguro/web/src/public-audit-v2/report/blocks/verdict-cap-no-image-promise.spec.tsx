import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import { legalCapReportWithScoreV3 } from "./verdict-legal-cap-fixtures.js";

describe("informe con tope 39", () => {
  afterEach(cleanup);

  it("explica la nota sin prometer ni enlazar ninguna imagen (las copias y la retención pueden no tenerla)", () => {
    const { container } = render(<PublicAuditReportView report={legalCapReportWithScoreV3()} />);
    const text = container.textContent ?? "";
    expect(text).toContain("39");
    expect(text).not.toMatch(/imagen|captura de pantalla|fotograf/iu);
    expect(container.querySelector("img")).toBeNull();
  });
});
