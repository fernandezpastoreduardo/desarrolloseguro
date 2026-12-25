import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NO_NOTICE_SPECIFIC_DISCLAIMER } from "../../copy/no-notice-copy.js";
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
    const region = screen.getByRole("region", { name: "Alcance jurídico y metodología" });
    expect(within(region).getAllByText(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1)).toHaveLength(1);
    expect(container.querySelector("details")).toBeNull();
    expect(container.textContent).not.toMatch(/€|infracción|multa|38\.4/u);
  });

  it("reúne el alcance jurídico que no va en la tarjeta (dictamen 41)", () => {
    render(<LegalProcedureBlock model={legalPresentationReport()} />);
    const region = screen.getByRole("region", { name: "Alcance jurídico y metodología" });
    expect(within(region).getByText("El precepto, la calificación y la autoridad indicados se aplican si el titular opera en España; si lo rige la normativa de otro país, pueden ser otros.")).toBeVisible();
    expect(within(region).getByText("El artículo 22.2 de la LSSI permite guardar o leer información en el dispositivo de una persona cuando antes se le ha informado con claridad y ha dado su consentimiento.")).toBeVisible();
    expect(within(region).getByText("El consentimiento se tiene que obtener antes de instalar o leer una cookie u otra tecnología parecida, no después.")).toBeVisible();
    expect(within(region).getByText("No necesita consentimiento el almacenamiento técnico que solo sirve para transmitir la comunicación o que es estrictamente necesario para prestar el servicio que la persona ha pedido. El informe no evalúa la finalidad de la cookie ni las exenciones del artículo 22.2 de la LSSI.")).toBeVisible();
    expect(within(region).getByText("La calificación definitiva corresponde a la Agencia Española de Protección de Datos (AEPD).")).toBeVisible();
    expect(within(region).queryByText("Alcance de este resultado")).toBeNull();
  });

  it("aparece también en el informe tal como lo sirve la API, sin consecuencias legales", () => {
    const served = { ...legalPresentationReport() };
    delete served.legalConsequences;
    render(<PublicAuditReportFindingsSection report={served} />);
    const region = screen.getByRole("region", { name: "Alcance jurídico y metodología" });
    expect(within(region).getByText("La calificación definitiva corresponde a la Agencia Española de Protección de Datos (AEPD).")).toBeVisible();
    expect(within(region).queryByText(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1)).toBeNull();
  });

  it("con ausencia de aviso lleva su descargo específico", () => {
    const report = legalPresentationReport(undefined, {
      findingCode: "no_notice_unexempt_cookies_before_choice", phase: "before_consent", conductCode: "unexempt_cookies_without_visible_consent",
    });
    render(<LegalProcedureBlock model={report} />);
    const region = screen.getByRole("region", { name: "Alcance jurídico y metodología" });
    expect(within(region).getByText("Alcance de este resultado")).toBeVisible();
    for (const paragraph of NO_NOTICE_SPECIFIC_DISCLAIMER) expect(within(region).getByText(paragraph)).toBeVisible();
  });

  it("en el informe completo, el bloque común aparece una vez y no hay cuantías", () => {
    const { container } = render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);
    expect(container.textContent?.split(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1)).toHaveLength(2);
    expect(container.textContent).not.toContain("€");
    expect(container.querySelectorAll('a[href^="#"]')).toHaveLength(0);
  });
});
