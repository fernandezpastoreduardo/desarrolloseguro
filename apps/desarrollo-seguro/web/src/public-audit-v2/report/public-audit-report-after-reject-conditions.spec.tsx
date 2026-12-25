import { cleanup, render, screen } from "@testing-library/react";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportFindingsSection } from "./public-audit-report-findings-section.js";
import { COOKIE_EVIDENCE_REF, OBSERVED_AT, legalPresentationReport } from "../test-support/legal-report-fixture.js";

const PREFIX = "Condiciones de medición: Observación posterior a la elección de rechazo en un navegador de perfil limpio, sin historial ni cookies previas. ";
const OBSERVED = "Después de que el robot seleccionara «Rechazar», se observó el comportamiento indicado en este hallazgo durante el periodo de comprobación.";
const UNCONFIRMED = "La observación describe el comportamiento detectado después del rechazo y no determina por sí sola la finalidad jurídica de la tecnología observada.";

type Row = Record<string, unknown>;

function rejectedReport(findingCode: string, rows: Row[] = [], status = "accredited"): PublicAuditPublishedReportV2 {
  const base = legalPresentationReport(OBSERVED_AT, { findingCode, phase: "rejected", conductCode: "tracker_storage_after_reject" });
  const evidence = rows.map((row, index) => ({
    evidenceRef: index === 0 ? COOKIE_EVIDENCE_REF : `123e4567-e89b-42d3-a456-42661417422${index}`,
    phase: "rejected",
    observedAt: OBSERVED_AT,
    ...row,
  }));
  return {
    ...base,
    evidence: rows.length === 0 ? base.evidence : evidence,
    findings: base.findings.map((finding) => ({
      ...finding,
      status,
      evidenceRefs: rows.length === 0 ? finding.evidenceRefs : evidence.map(({ evidenceRef }) => evidenceRef),
    })),
    ...(status === "candidate" ? { legalConsequences: [] } : {}),
  } as unknown as PublicAuditPublishedReportV2;
}

function conditions(report: PublicAuditPublishedReportV2): string {
  render(<PublicAuditReportFindingsSection report={report} />);
  return screen.getByText("Condiciones de medición:").closest("p")!.textContent!;
}

describe("measurement conditions of a finding observed after rejecting (dictamen 39, p.1)", () => {
  afterEach(cleanup);

  it("names the observed cookie and storage key when their installation is accredited", () => {
    const report = rejectedReport("tracking_storage_appears_after_reject", [
      { type: "cookie", name: "_ga" },
      { type: "web_storage", keyName: "_fbp" },
      { type: "cookie", name: "_ga" },
    ]);
    expect(conditions(report)).toBe(
      `${PREFIX}Después de seleccionar «Rechazar», se observó la instalación o transmisión de «_ga» y «_fbp» durante el periodo de comprobación.`,
    );
  });

  it("does not invent a technology name when the report brings none", () => {
    expect(conditions(rejectedReport("tracking_storage_appears_after_reject"))).toBe(`${PREFIX}${OBSERVED}`);
  });

  it.each(["tracking_storage_persists_after_reject", "tracking_identifier_after_reject"])(
    "states the observed behaviour for %s",
    (findingCode) => {
      expect(conditions(rejectedReport(findingCode))).toBe(`${PREFIX}${OBSERVED}`);
    },
  );

  it.each([
    "tracking_request_after_reject",
    "tracking_request_attempt_after_reject",
    "tracking_identifier_request_after_reject",
  ])("does not determine the legal purpose for the candidate %s", (findingCode) => {
    expect(conditions(rejectedReport(findingCode, [], "candidate"))).toBe(`${PREFIX}${UNCONFIRMED}`);
  });

  it("adds the approved individual statement to an accredited finding", () => {
    render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);
    expect(screen.getByText("Se ha acreditado un hecho incompatible con el requisito indicado en este informe.")).toBeInTheDocument();
  });

  it("uses the approved block meaning", () => {
    render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);
    expect(screen.getByText(
      "La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.",
    )).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Incumplimientos? legal(es)? acreditados?|la ley prohíbe/u);
  });
});
