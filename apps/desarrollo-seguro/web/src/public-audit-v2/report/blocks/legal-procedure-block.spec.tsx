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

  it("pinta el bloque común literal una sola vez, visible; solo las referencias de evidencia van al detalle técnico", () => {
    const { container } = render(<LegalProcedureBlock model={legalPresentationReport()} />);
    const region = screen.getByRole("region", { name: "Normativa y procedimiento" });
    expect(within(region).getAllByText(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1)).toHaveLength(1);
    const details = container.querySelectorAll("details");
    expect(details).toHaveLength(1);
    expect(details[0]).toHaveTextContent("Detalle técnico: referencias de evidencia");
    expect(details[0]!.textContent).not.toContain(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1);
    expect(container.textContent).not.toMatch(/€|infracción|multa|38\.4/u);
  });

  it("en el informe completo, el bloque común aparece una vez y no hay cuantías", () => {
    const { container } = render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);
    expect(container.textContent?.split(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1)).toHaveLength(2);
    expect(container.textContent).not.toContain("€");
    expect(container.querySelectorAll('a[href^="#"]')).toHaveLength(0);
  });
});
