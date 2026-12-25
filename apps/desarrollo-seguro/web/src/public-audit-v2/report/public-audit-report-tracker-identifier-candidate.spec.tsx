import { cleanup, render, screen, within } from "@testing-library/react";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportFindingsSection } from "./public-audit-report-findings-section.js";
import { publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";

const FINDING_ID = "123e4567-e89b-42d3-a456-426614174302";
const REQUEST_EVIDENCE_REF = "123e4567-e89b-42d3-a456-426614174312";
const OBSERVED_AT = "2026-12-10T10:00:00.000Z";
const CANDIDATE_TITLE = "Peticiones con parámetros potencialmente identificativos tras rechazar el consentimiento";

/**
 * Presentation-only report with the candidate of rule `tracker_identifier_after_reject_v1`: a pending legal review, with
 * no source, no legal basis and no legal consequence. The section does not re-parse the DTO.
 */
function identifierCandidateReport(): PublicAuditPublishedReportV2 {
  const base = publicAuditReportV2Fixture("complete");
  const requestRow = {
    ...base.evidence[0], evidenceRef: REQUEST_EVIDENCE_REF, type: "third_party_request", phase: "rejected",
    resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true, observedAt: OBSERVED_AT,
    recognition: { origin: "curated", providerId: "example-analytics", category: "analytics" },
  };
  return {
    ...base,
    evidence: [requestRow, ...base.evidence.slice(1)],
    findings: [{
      findingId: FINDING_ID,
      findingCode: "tracking_identifier_request_after_reject",
      classification: "legal",
      phase: "rejected",
      status: "candidate",
      severity: "grave",
      certainty: "possible",
      evidenceRefs: [REQUEST_EVIDENCE_REF],
      sourceRefs: [],
      legalBasisRefs: [],
    }],
    legalConsequences: [],
  } as unknown as PublicAuditPublishedReportV2;
}

describe("pending identifier request candidate after rejecting (tracker_identifier_after_reject_v1)", () => {
  afterEach(cleanup);

  it("lists the candidate under «Pendiente de confirmar» with its neutral copy, never as an accredited breach", () => {
    render(<PublicAuditReportFindingsSection report={identifierCandidateReport()} />);

    expect(screen.queryByRole("region", { name: "Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro" })).not.toBeInTheDocument();
    const pending = screen.getByRole("region", { name: "Pendiente de confirmar y pistas de revisión" });
    const finding = within(pending).getByRole("heading", { level: 3, name: CANDIDATE_TITLE }).closest("li")!;
    expect(within(finding).getByText(/parámetros habitualmente utilizados para transportar identificadores/u)).toBeInTheDocument();
    expect(within(finding).getByText(/no acredita por sí sola la transmisión de identificadores personales/u)).toBeInTheDocument();
    expect(within(finding).getByText(/Posible · Tras rechazar/u)).toBeInTheDocument();
    expect(within(finding).getByText(/no se presenta como hecho acreditado/u)).toBeInTheDocument();
  });

  it("never renders a legal consequence, a fine or an accredited breach for the candidate", () => {
    const { container } = render(<PublicAuditReportFindingsSection report={identifierCandidateReport()} />);
    expect(screen.queryByRole("region", { name: "Alcance jurídico y metodología" })).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Hallazgo jurídico acreditado|Multa máxima prevista|Calificación legal/u);
  });
});
