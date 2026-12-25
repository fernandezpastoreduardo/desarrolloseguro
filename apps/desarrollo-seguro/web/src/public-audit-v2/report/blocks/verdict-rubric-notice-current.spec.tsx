import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportView } from "../public-audit-report.js";
import { CURRENT_PUBLIC_AUDIT_RUBRIC_VERSION } from "./current-rubric.js";
import { selectVerdict } from "./verdict-presenter.js";
import { reportWithScoreV3 } from "./verdict-score-v3-fixtures.js";

describe("Aviso de rúbrica anterior con la metodología en vigor (sin mock)", () => {
  afterEach(cleanup);

  it("con la nota de Seguridad encendida la rúbrica vigente es la V3", () => {
    expect(CURRENT_PUBLIC_AUDIT_RUBRIC_VERSION).toBe("public-audit-rubric-v3");
  });

  it("un informe escrito con la rúbrica vigente no lleva el aviso", () => {
    const report = { ...reportWithScoreV3({ score: 81 }), rubricVersion: "public-audit-rubric-v3" as const };
    expect(selectVerdict(report).rubricNotice).toBeNull();
    render(<PublicAuditReportView report={report} />);
    expect(screen.queryByText(/Rúbrica anterior/u)).not.toBeInTheDocument();
  });

  it("un informe guardado con la rúbrica V2 sí lo lleva", () => {
    const report = reportWithScoreV3({ score: 81 });
    expect(report.rubricVersion).toBe("public-audit-rubric-v2");
    expect(selectVerdict(report).rubricNotice).toMatch(/^Rúbrica anterior\./u);
  });
});
