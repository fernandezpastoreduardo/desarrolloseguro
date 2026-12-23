import { describe, expect, it } from "vitest";
import type { PublicAuditReport } from "../report-block.js";
import { selectTechnicalFindings } from "./technical-findings-presenter.js";

const FINDING_ID = "a1000000-0000-4000-8000-000000000001";

function reportWith(findings: unknown[]): PublicAuditReport {
  return { hostname: "example.org", findings, sources: [] } as never;
}

const httpsFinding = {
  findingId: FINDING_ID,
  findingCode: "https_redirect_missing",
  classification: "technical",
  phase: "before_consent",
  status: "accredited",
  severity: "grave",
  certainty: "confirmed",
  evidenceRefs: [],
  sourceRefs: [],
  legalBasisRefs: [],
};

describe("technical findings presenter: https_redirect_missing", () => {
  it("shows the approved title and the variant A text with the examined address of the report", () => {
    const model = selectTechnicalFindings(reportWith([httpsFinding]));
    expect(model?.findings).toHaveLength(1);
    const [finding] = model!.findings;
    expect(finding!.title).toBe("El sitio sirve su contenido mediante HTTP sin cifrar");
    expect(finding!.description).toContain("al acceder a http://example.org/ mediante HTTP");
    expect(finding!.description).not.toContain("[dirección examinada]");
  });

  it("keeps the origin note next to the finding", () => {
    const [finding] = selectTechnicalFindings(reportWith([httpsFinding]))!.findings;
    expect(finding!.description).toContain(
      "Este resultado describe el comportamiento del servidor ante una solicitud directa de la herramienta de análisis.",
    );
  });
});
