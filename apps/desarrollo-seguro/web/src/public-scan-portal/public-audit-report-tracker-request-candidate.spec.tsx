import { cleanup, render, screen, within } from "@testing-library/react";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportFindingsSection } from "./public-audit-report-findings-section.js";
import { publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";

const FINDING_ID = "123e4567-e89b-42d3-a456-426614174301";
const REQUEST_EVIDENCE_REF = "123e4567-e89b-42d3-a456-426614174311";
const OBSERVED_AT = "2026-12-10T10:00:00.000Z";
const CANDIDATE_TITLE = "Peticiones a un proveedor de rastreo tras rechazar el consentimiento";

/**
 * Presentation-only report with the candidate of rule `tracker_request_after_reject_v1`: a pending legal review, with
 * no source, no legal basis and no legal consequence. The section does not re-parse the DTO.
 */
function requestCandidateReport(observedAt: string | null = OBSERVED_AT): PublicAuditPublishedReportV2 {
  const base = publicAuditReportV2Fixture("complete");
  const requestRow: Record<string, unknown> = {
    ...base.evidence[0], evidenceRef: REQUEST_EVIDENCE_REF, type: "third_party_request", phase: "rejected",
    resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: false,
    recognition: { origin: "curated", providerId: "example-analytics", category: "analytics" },
  };
  if (observedAt === null) delete requestRow.observedAt;
  else requestRow.observedAt = observedAt;
  return {
    ...base,
    evidence: [requestRow, ...base.evidence.slice(1)],
    findings: [{
      findingId: FINDING_ID,
      findingCode: "tracking_request_after_reject",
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

describe("pending request candidate after rejecting (tracker_request_after_reject_v1)", () => {
  afterEach(cleanup);

  it("lists the candidate under «Pendiente de confirmar» with its neutral copy, never as an accredited breach", () => {
    render(<PublicAuditReportFindingsSection report={requestCandidateReport()} />);

    expect(screen.getByText("No hay hallazgos acreditados en este informe.")).toBeInTheDocument();
    const pending = screen.getByText("Pendiente de confirmar (1)").closest("details")!;
    const finding = within(pending).getByRole("heading", { level: 3, name: CANDIDATE_TITLE }).closest("li")!;
    expect(within(finding).getByText(/Pendiente de revisión jurídica; no se atribuye aún una infracción\./u)).toBeInTheDocument();
    expect(within(finding).getByText(/Posible · Tras rechazar/u)).toBeInTheDocument();
    expect(within(finding).getByText(/no se presenta como hecho acreditado/u)).toBeInTheDocument();
  });

  it("shows the observation date and conditions of the measurement, without the legal disclaimer of an accredited finding", () => {
    render(<PublicAuditReportFindingsSection report={requestCandidateReport()} />);
    const finding = screen.getByRole("heading", { level: 3, name: CANDIDATE_TITLE }).closest("li")!;
    expect(within(finding).getByText(/Fecha de observación:/u).closest("p")).toHaveTextContent("UTC.");
    expect(within(finding).getByText(/Condiciones de medición:/u)).toBeInTheDocument();
    expect(within(finding).queryByText(/Es un hecho medido, no una resolución sancionadora/u)).not.toBeInTheDocument();
  });

  it("never renders a legal consequence, a fine or a breach heading for the candidate", () => {
    const { container } = render(<PublicAuditReportFindingsSection report={requestCandidateReport()} />);
    expect(screen.queryByRole("heading", { name: "Incumplimientos legales acreditados y consecuencias previstas" })).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Incumplimiento legal acreditado|Multa máxima prevista|Calificación legal/u);
  });

  it("says the observation date is unavailable instead of inventing one", () => {
    render(<PublicAuditReportFindingsSection report={requestCandidateReport(null)} />);
    const finding = screen.getByRole("heading", { level: 3, name: CANDIDATE_TITLE }).closest("li")!;
    expect(within(finding).getByText("Fecha de observación no disponible.")).toBeInTheDocument();
  });
});
