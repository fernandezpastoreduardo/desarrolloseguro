import { describe, expect, it } from "vitest";
import { legalPresentationReport } from "../../test-support/legal-report-fixture.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { parsePublicAuditReportResponse } from "../public-audit-report-parser.js";
import { selectLegalFindings } from "./legal-findings-presenter.js";
import { selectLegalProcedure } from "./legal-procedure-presenter.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";

/** AMT2: la API v2 ya no sirve `legalConsequences`; la web debe tratar su ausencia sin fallar ni inventar normativa. */
function withoutLegalConsequences() {
  const report: Record<string, unknown> = { ...legalPresentationReport() };
  delete report.legalConsequences;
  return report as ReturnType<typeof legalPresentationReport>;
}

describe("AMT2 · legalConsequences ausente en V2", () => {
  // Dictamen 41, p.2: el alcance jurídico acompaña al hallazgo aunque no haya consecuencias (el bloque común sigue sin pintarse).
  it("mantiene el alcance jurídico cuando el informe no trae legalConsequences", () => {
    expect(selectLegalProcedure(withoutLegalConsequences())).not.toBeNull();
  });

  it("presenta los hallazgos legales sin provisiones ni cuantías cuando falta legalConsequences", () => {
    const model = selectLegalFindings(withoutLegalConsequences());
    expect(model).not.toBeNull();
    for (const card of model?.cards ?? []) {
      expect(card.provisions).toEqual([]);
      expect(card.conductLabel).toBeNull();
    }
  });

  it("el parser de respuesta acepta un informe V2 sin legalConsequences", () => {
    const report: Record<string, unknown> = { ...publicAuditReportV2Fixture("complete") };
    delete report.legalConsequences;
    const parsed = parsePublicAuditReportResponse(report, REPORT_ID, "example.org");
    expect(parsed).toMatchObject({ reportId: REPORT_ID, policyVersion: "public-audit-published-report-v2" });
    expect(parsed).not.toHaveProperty("legalConsequences");
  });
});
