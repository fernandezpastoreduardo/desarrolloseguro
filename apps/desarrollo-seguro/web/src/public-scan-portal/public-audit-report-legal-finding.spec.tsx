import { cleanup, render, screen, within } from "@testing-library/react";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportFindingsSection } from "./public-audit-report-findings-section.js";
import { publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";

const FINDING_ID = "123e4567-e89b-42d3-a456-426614174201";
const COOKIE_EVIDENCE_REF = "123e4567-e89b-42d3-a456-426614174211";

/**
 * Presentation-only report: the public parser does not accept a legal finding without its measurement chain
 * (cookie rows plus causal validation), which is out of scope here. The findings section does not re-parse the DTO,
 * so the legal finding and its consequence are attached to a parser-valid report in memory.
 */
function legalPresentationReport(): PublicAuditPublishedReportV2 {
  const base = publicAuditReportV2Fixture("complete");
  return {
    ...base,
    findings: base.findings.map((finding) => ({
      ...finding,
      findingCode: "tracking_storage_before_choice",
      classification: "legal",
      severity: "grave",
      evidenceRefs: [COOKIE_EVIDENCE_REF],
      sourceRefs: ["es-lssi"],
      legalBasisRefs: ["es-lssi"],
    })),
    sources: [...base.sources, {
      sourceRef: "es-lssi",
      version: "es-lssi-v1",
      kind: "legal_primary",
      issuer: "Boletín Oficial del Estado",
      title: "Ley 34/2002 (texto consolidado)",
      url: "https://www.boe.es/eli/es/l/2002/07/11/34/con",
      jurisdiction: "ES",
      language: "es",
      revision: "Consolidated text; informational consolidation",
      license: "not-stated-by-publisher",
      retrievedAt: "2026-12-10T12:00:00.000Z",
      reviewedAt: "2026-12-10T12:00:00.000Z",
    }],
    legalConsequences: [{
      findingId: FINDING_ID,
      conductCode: "tracker_storage_without_consent",
      provisions: [{
        lawCode: "es-lssi",
        version: "es-lssi-v1",
        article: "38.4.g",
        classification: "administrative_offence",
        competentAuthority: { code: "aepd", sourceRefs: ["es-lssi"] },
        actionRouteCode: "ex_officio_or_complaint",
        sanction: {
          currency: "EUR",
          minimumAmount: null,
          maximumAmount: 30000,
          percentageOfTurnover: null,
          conditionCodes: ["not_specified_in_source"],
        },
        sourceRefs: ["es-lssi"],
        reviewedAt: "2026-12-10T12:00:00.000Z",
      }],
    }],
  } as unknown as PublicAuditPublishedReportV2;
}

describe("accredited legal finding presentation", () => {
  afterEach(cleanup);

  it("names the finding as an accredited legal breach once, without a doubled prefix", () => {
    render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);

    const headings = screen.getAllByRole("heading", { level: 3, name: /Cookies de seguimiento antes de elegir/iu });
    expect(headings.map((heading) => heading.textContent)).toEqual([
      "Incumplimiento legal acreditado: cookies de seguimiento antes de elegir",
    ]);
    expect(screen.queryByText(/Incumplimiento legal acreditado: Incumplimiento legal acreditado/u)).not.toBeInTheDocument();
  });

  it("shows precepto, competent authority, action route and the maximum fine with the legal disclaimer", () => {
    render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);

    const legal = screen.getByRole("heading", { name: "Incumplimientos legales acreditados y consecuencias previstas" }).closest("section")!;
    expect(within(legal).getByText(/Conducta:/u).closest("p")).toHaveTextContent(
      "Conducta: Instalación o acceso a cookies o almacenamiento de seguimiento antes de cualquier elección de consentimiento.",
    );
    expect(within(legal).getByText(/Precepto:/u).closest("p")).toHaveTextContent("Precepto: Ley 34/2002 (texto consolidado), art. 38.4.g.");
    expect(within(legal).getByText(/Clasificación:/u).closest("p")).toHaveTextContent("Clasificación: infracción administrativa.");
    expect(within(legal).getByText(/Organismo competente:/u).closest("p")).toHaveTextContent(
      "Organismo competente: Agencia Española de Protección de Datos (AEPD).",
    );
    expect(within(legal).getByText(/Vía de actuación:/u).closest("p")).toHaveTextContent("De oficio o por denuncia; la denuncia no es requisito.");
    expect(within(legal).getByText(/Multa máxima prevista:/u).closest("p")).toHaveTextContent("Multa máxima prevista: 30.000,00 €.");
    expect(within(legal).getByText(/no es una sanción impuesta ni automática/u)).toBeInTheDocument();
    expect(within(legal).queryByText(/Escala económica/u)).not.toBeInTheDocument();
  });

  it("keeps the wording contundent: a legal breach, never a signal or a risk", () => {
    const { container } = render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);
    expect(container.textContent).not.toMatch(/señal|riesgo/iu);
  });
});
