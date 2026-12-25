import * as origin from "@desarrolloseguro/core/public-audit-published-copy-v1";
import { describe, expect, it } from "vitest";
import * as approved from "./approved-legal-texts.js";
import * as copy from "../report/public-audit-report-copy.js";
import * as rectification from "../report/public-audit-report-legal-common-block.js";
import * as advisory from "../report/public-audit-model-advisory-copy-v2.js";

describe("approved legal texts", () => {
  it("re-exports the very same values as their origin, without rewriting them", () => {
    expect(approved.PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1).toBe(origin.PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1);
    expect(approved.PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1).toBe(origin.PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1);
    expect(approved.PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1).toBe(origin.PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1);
    expect(approved.removePublicAuditLegalConsequenceBlockV1).toBe(origin.removePublicAuditLegalConsequenceBlockV1);
    expect(approved.resolvePublicAuditFindingCopyV1).toBe(origin.resolvePublicAuditFindingCopyV1);
    expect(approved.LEGAL_RECTIFICATION_LEAD_V1).toBe(rectification.LEGAL_RECTIFICATION_LEAD_V1);
    expect(approved.LEGAL_RECTIFICATION_LINK_TEXT_V1).toBe(rectification.LEGAL_RECTIFICATION_LINK_TEXT_V1);
    expect(approved.LEGAL_RECTIFICATION_HREF_V1).toBe(rectification.LEGAL_RECTIFICATION_HREF_V1);
    expect(approved.FINDING_SEVERITY_LABEL).toBe(copy.FINDING_SEVERITY_LABEL);
    expect(approved.getLegalConductLabel).toBe(copy.getLegalConductLabel);
    expect(approved.resolvePublicAuditModelAdvisoryCopyV2).toBe(advisory.resolvePublicAuditModelAdvisoryCopyV2);
  });

  it("keeps the fixed wording that the interface must show verbatim", () => {
    expect(approved.PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1).toContain("La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.");
    expect(approved.PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1).not.toMatch(/infracción|multa|38\.4|30\.000|€/iu);
    expect(approved.PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1).toBe("El precepto, la calificación jurídica y la autoridad competente se muestran como referencia metodológica de DesarrolloSeguro. Este resultado no constituye una resolución administrativa ni determina por sí solo la imposición de una sanción.");
    expect(approved.FINDING_SEVERITY_LABEL).toBe("Severidad del informe (criterio interno)");
  });

  it("separates the common block from a finding description and leaves other texts untouched", () => {
    const own = "Descripción propia del hallazgo.";
    const withBlock = `${own} ${approved.PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1}`;
    expect(approved.removePublicAuditLegalConsequenceBlockV1(withBlock)).toBe(own);
    expect(approved.removePublicAuditLegalConsequenceBlockV1(own)).toBe(own);
  });
});
