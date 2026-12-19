import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportDataSection } from "./public-audit-report-data-section.js";
import { getEvidenceSubjectLabel, getEvidenceTypeLabel } from "./public-audit-report-copy.js";
import { publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";

/* Fila de evidencia de rendimiento (tarea 7b): etiqueta provisional y sujeto por perfil y estado, sin hostname. */
const PERFORMANCE_ROW = {
  evidenceRef: "c0000000-0000-4000-8000-000000000020", type: "performance_measurement" as const,
  phase: "before_consent" as const, observedAt: "2026-12-19T10:00:00.000Z", profile: "mobile" as const, status: "measured" as const,
};

describe("evidencia de rendimiento en el informe (tarea 7b)", () => {
  afterEach(cleanup);

  it("etiqueta el tipo y nombra el perfil y el estado, sin hostname", () => {
    expect(getEvidenceTypeLabel("performance_measurement")).toBe("Medición de rendimiento (provisional)");
    expect(getEvidenceSubjectLabel(PERFORMANCE_ROW)).toBe("Móvil: medición completa");
    expect(getEvidenceSubjectLabel({ ...PERFORMANCE_ROW, profile: "desktop", status: "not_measured_failed" }))
      .toBe("Escritorio: medición incompleta: falló la medición");
  });

  it("renderiza la fila de rendimiento junto a las demás sin romper la lista", () => {
    const report = publicAuditReportV2Fixture("complete");
    render(<PublicAuditReportDataSection report={{ ...report, evidence: [...report.evidence, PERFORMANCE_ROW] }} />);
    expect(screen.getByText("Medición de rendimiento (provisional)")).toBeInTheDocument();
    expect(screen.getByText("Móvil: medición completa")).toBeInTheDocument();
  });
});
