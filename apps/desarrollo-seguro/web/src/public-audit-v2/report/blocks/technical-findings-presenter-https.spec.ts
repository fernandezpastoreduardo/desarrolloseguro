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

describe("technical findings presenter: tls_certificate_expired (dictamen 24)", () => {
  const tlsFinding = { ...httpsFinding, findingId: "a1000000-0000-4000-8000-000000000002", findingCode: "tls_certificate_expired" };

  it("shows the approved title and literal with the HTTPS address of the report, without legal wording", () => {
    const [finding] = selectTechnicalFindings(reportWith([tlsFinding]))!.findings;
    expect(finding!.title).toBe("El certificado TLS del sitio no es válido para la conexión observada");
    expect(finding!.description).toMatch(/^Durante el análisis, la conexión HTTPS a https:\/\/example\.org\/ no pudo validarse correctamente: el certificado presentado había caducado\. /u);
    expect(finding!.description).toContain("no determina por sí solo la existencia de una infracción legal.");
    expect(finding!.description).not.toContain("[dirección examinada]");
    expect(finding!.description).not.toMatch(/incumplimiento|inseguro|vulnerable/iu);
  });
});
