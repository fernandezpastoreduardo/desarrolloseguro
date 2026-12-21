import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportConsentSection } from "./public-audit-report-consent-section.js";
import { publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";

describe("PublicAuditReportConsentSection", () => {
  afterEach(cleanup);

  it("separates outcome, status and cause in each observation", () => {
    const report = publicAuditReportV2Fixture();
    const base = report.observations[0]!;
    const withCause = { ...base, controlId: "DS-PRIV-02", causeCode: "evidence_sanitization_failed" as const };
    render(<PublicAuditReportConsentSection report={{ ...report, observations: [base, withCause] }} />);

    const items = screen.getAllByText(/^Observación con perjuicio · Observada/u);
    expect(items[0]).toHaveTextContent(/^Observación con perjuicio · Observada$/u);
    expect(items[1]?.textContent).toMatch(/^Observación con perjuicio · Observada · .+/u);
    expect(items[1]?.textContent).not.toMatch(/perjuicioObservada/u);
  });
});
