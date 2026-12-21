import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1 } from "../../legal-texts/approved-legal-texts.js";
import { legalPresentationReport } from "../../test-support/legal-report-fixture.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { PublicAuditReportFindingsSection } from "../public-audit-report-findings-section.js";
import { LegalProcedureBlock } from "./legal-procedure-block.js";
import { selectLegalProcedure } from "./legal-procedure-presenter.js";

describe("selectLegalProcedure", () => {
  it("solo hay bloque cuando el informe trae consecuencias legales", () => {
    expect(selectLegalProcedure(publicAuditReportV2Fixture("complete"))).toBeNull();
    expect(selectLegalProcedure(legalPresentationReport())).not.toBeNull();
  });
});

describe("LegalProcedureBlock", () => {
  afterEach(cleanup);

  it("pinta el bloque común literal una sola vez, sin plegable", () => {
    const { container } = render(<LegalProcedureBlock model={legalPresentationReport()} />);
    const region = screen.getByRole("region", { name: "Normativa y procedimiento" });
    expect(within(region).getAllByText(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1)).toHaveLength(1);
    expect(container.querySelector("details")).toBeNull();
    expect(container.textContent?.match(/€/gu)).toHaveLength(1);
  });

  it("en el informe completo, el bloque común aparece una vez y la cuantía no se repite en las tarjetas", () => {
    const { container } = render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);
    expect(container.textContent?.split(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1)).toHaveLength(2);
    expect(container.textContent?.match(/€/gu)).toHaveLength(1);
    expect(container.querySelectorAll('a[href^="#"]')).toHaveLength(0);
  });
});
