import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportDataSection } from "./public-audit-report-data-section.js";
import { getEvidenceSubjectLabel, getEvidenceTypeLabel } from "./public-audit-report-copy.js";
import { publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";

const MEASUREMENT = {
  evidenceRef: "c0000000-0000-4000-8000-000000000010", type: "identifier_measurement" as const,
  phase: "before_consent" as const, observedAt: "2026-12-11T10:00:00.000Z", status: "not_measured_budget" as const,
  completedProofs: ["stored"] as ("stored" | "repeated")[],
};
const TRANSMISSION = {
  evidenceRef: "c0000000-0000-4000-8000-000000000011", type: "identifier_transmission" as const,
  phase: "before_consent" as const, observedAt: "2026-12-11T10:00:00.000Z", providerId: "alpha-ads", proof: "stored" as const,
};

describe("evidencia de la medición sin cookies en el informe (C3b-1)", () => {
  afterEach(cleanup);

  it("uses neutral copy for both rows, with no legal wording", () => {
    expect(getEvidenceTypeLabel("identifier_transmission")).toBe("Identificador transmitido a un proveedor (medido)");
    expect(getEvidenceTypeLabel("identifier_measurement")).toBe("Medición de identificadores sin cookies");
    expect(getEvidenceSubjectLabel(TRANSMISSION)).toBe("alpha-ads");
    expect(getEvidenceSubjectLabel(MEASUREMENT)).toBe("Medición incompleta: la prueba de repetición no pudo completarse");
    expect(getEvidenceSubjectLabel({ ...MEASUREMENT, completedProofs: [] as ("stored" | "repeated")[] })).toBe("Medición incompleta: se agotó el tiempo");
    expect(getEvidenceSubjectLabel({ ...MEASUREMENT, status: "measured" as const, completedProofs: ["stored"] as ("stored" | "repeated")[] })).toBe("Medición completa");
    expect(getEvidenceSubjectLabel({ ...MEASUREMENT, status: "not_measured_failed" as const, completedProofs: ["repeated"] as ("stored" | "repeated")[] }))
      .toBe("Medición incompleta: la prueba de almacenamiento no pudo completarse");
  });

  it("renders the rows in the evidence list without breaking the report view", () => {
    const report = publicAuditReportV2Fixture("complete");
    render(<PublicAuditReportDataSection report={{ ...report, evidence: [...report.evidence, MEASUREMENT, TRANSMISSION] }} />);
    expect(screen.getByText("Identificador transmitido a un proveedor (medido)")).toBeInTheDocument();
    expect(screen.getByText("Medición de identificadores sin cookies")).toBeInTheDocument();
    expect(screen.getByText("alpha-ads")).toBeInTheDocument();
    expect(screen.getByText("Medición incompleta: la prueba de repetición no pudo completarse")).toBeInTheDocument();
    expect(screen.queryByText(/hallazgo|infracción|incumpl|LSSI/iu)).toBeNull();
  });
});
