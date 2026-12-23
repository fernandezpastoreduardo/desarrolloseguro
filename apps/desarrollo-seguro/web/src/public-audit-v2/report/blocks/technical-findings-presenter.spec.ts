import { describe, expect, it } from "vitest";
import type { PublicAuditReport } from "../report-block.js";
import { selectTechnicalFindings } from "./technical-findings-presenter.js";

const obsoleteTlsFinding = {
  findingId: "11111111-1111-4111-8111-111111111111",
  findingCode: "tls_obsolete_protocols_accepted",
  classification: "technical",
  phase: "before_consent",
  status: "accredited",
  severity: "moderate",
  certainty: "confirmed",
  evidenceRefs: ["evidence-tls-01"],
  sourceRefs: [],
  legalBasisRefs: [],
  acceptedVersions: ["TLS 1.0", "TLS 1.1"],
};

const reportWith = (finding: object) => ({ findings: [finding] }) as unknown as PublicAuditReport;

describe("technical findings presenter: obsolete TLS finding", () => {
  it("shows the lawyer-approved title and description with the accepted versions", () => {
    const model = selectTechnicalFindings(reportWith(obsoleteTlsFinding));
    expect(model?.findings).toEqual([expect.objectContaining({
      title: "El servidor acepta versiones obsoletas de TLS",
      description: "Durante el análisis se comprobó que el servidor acepta conexiones mediante versiones obsoletas de TLS (TLS 1.0 y TLS 1.1), que no se recomiendan para proteger las comunicaciones actuales.",
    })]);
  });

  it("fails loudly instead of publishing a description without the accepted versions", () => {
    const withoutVersions = { ...obsoleteTlsFinding, acceptedVersions: undefined };
    expect(() => selectTechnicalFindings(reportWith(withoutVersions))).toThrow("public_audit_tls_versions_missing");
  });
});
