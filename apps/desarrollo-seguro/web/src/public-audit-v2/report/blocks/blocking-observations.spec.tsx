import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BLOCKING_CAUSE_PLAIN, BLOCKING_OBSERVATION_COPY } from "../../copy/blocking-observation-copy.js";
import { PublicAuditReportView } from "../public-audit-report.js";
import { reportWithBlockingCauses } from "./blocking-observations-fixtures.js";
import { selectBlockingObservations } from "./blocking-observations.js";

const CONSENT_GAP = { controlId: "DS-CONSENT-01", stage: "consent", causeCode: "consent_browser_navigation_blocked" };
const FORBIDDEN = /cumple|incumple|vulnerable|infracci[oó]n|ilegal/iu;

function blockingList(container: HTMLElement): HTMLElement {
  return within(container).getByRole("list", { name: BLOCKING_OBSERVATION_COPY.listLabel });
}

describe("Lista de observaciones que bloquean la nota (P-5)", () => {
  afterEach(cleanup);

  it("tipo panelsandwich: consentimiento y cabeceras, en ese orden, con causa llana", () => {
    const report = reportWithBlockingCauses({ gaps: [CONSENT_GAP], headersCause: "headers_redirect_path_not_observed" });
    const { container } = render(<PublicAuditReportView report={report} />);
    const items = within(blockingList(container)).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain("Consentimiento");
    expect(items[0]?.textContent).toContain(BLOCKING_CAUSE_PLAIN.consent_browser_navigation_blocked);
    expect(items[1]?.textContent).toContain("Cabeceras de seguridad");
    expect(items[1]?.textContent).toContain(BLOCKING_CAUSE_PLAIN.headers_redirect_path_not_observed);
    expect(container.textContent).not.toContain("Causa técnica registrada");
    expect(container.textContent ?? "").not.toMatch(FORBIDDEN);
    expect(container.querySelector(".ds-verdict__no-score")).toBeNull();
  });

  it("el rótulo técnico va en un plegable cerrado y el código crudo nunca es texto principal", () => {
    const report = reportWithBlockingCauses({ gaps: [CONSENT_GAP], headersCause: "headers_tls_certificate_invalid" });
    const { container } = render(<PublicAuditReportView report={report} />);
    const details = screen.getByText(BLOCKING_OBSERVATION_COPY.technicalSummary).closest("details") as HTMLElement;
    expect(details).not.toHaveAttribute("open");
    expect(within(details).getByText(/El certificado no superó la validación en la petición de cabeceras/u)).toBeInTheDocument();
    expect(blockingList(container).textContent).not.toMatch(/headers_|consent_browser_/u);
  });

  it("solo una causa: una única entrada", () => {
    const report = reportWithBlockingCauses({ gaps: [CONSENT_GAP] });
    expect(selectBlockingObservations(report).map(({ key }) => key)).toEqual(["DS-CONSENT-01"]);
  });

  it("captura declarada con observación esencial completa: no bloquea la nota ni aparece en la lista", () => {
    const CAPTURE_GAP = { controlId: "DS-CAPTURE-01", stage: "capture", causeCode: "capture_observation_incomplete" };
    const report = reportWithBlockingCauses({ gaps: [CAPTURE_GAP] });
    const complete = { ...report, coverage: { ...report.coverage, essentialObservationStatus: "complete" as const } };
    expect(selectBlockingObservations(complete)).toEqual([]);
    // Con la observación esencial incompleta la misma laguna sí bloquea la nota.
    expect(selectBlockingObservations(report).map(({ key }) => key)).toEqual(["DS-CAPTURE-01"]);
  });

  it("solo cabeceras: una entrada sin tocar la cobertura", () => {
    const report = reportWithBlockingCauses({ gaps: [], headersCause: "headers_connection_failed" });
    expect(selectBlockingObservations(report).map(({ key }) => key)).toEqual(["DS-HDR-01"]);
    expect(report.coverage.unobserved).toHaveLength(0);
  });

  it("causa legacy: texto llano propio, no el respaldo genérico", () => {
    const report = reportWithBlockingCauses({
      gaps: [{ controlId: "DS-CONSENT-01", stage: "consent", causeCode: "consent_observation_failed" }],
      headersCause: "headers_metadata_unavailable",
    });
    const [consent, headers] = selectBlockingObservations(report);
    expect(consent?.plain).toBe(BLOCKING_CAUSE_PLAIN.consent_observation_failed);
    expect(headers?.plain).toBe(BLOCKING_CAUSE_PLAIN.headers_metadata_unavailable);
  });

  it("causa desconocida: respaldo seguro, sin código crudo ni «Causa técnica registrada»", () => {
    const report = reportWithBlockingCauses({ gaps: [{ controlId: "DS-PRIV-01", stage: "capture", causeCode: "evidence_sanitization_failed" }] });
    const [item] = selectBlockingObservations(report);
    expect(item?.plain).toBe(BLOCKING_OBSERVATION_COPY.unknownPlain);
    const unknown = { ...report, coverage: { ...report.coverage, unobserved: [{ ...report.coverage.unobserved[0]!, causeCode: "causa_futura_x" }] } };
    const [future] = selectBlockingObservations(unknown);
    expect(future?.plain).toBe(BLOCKING_OBSERVATION_COPY.unknownPlain);
    expect(future?.technical).toBeNull();
    const { container } = render(<PublicAuditReportView report={unknown} />);
    expect(blockingList(container).textContent).not.toContain("causa_futura_x");
    expect(container.querySelector(".ds-verdict")?.textContent).not.toContain("Causa técnica registrada");
  });
});
