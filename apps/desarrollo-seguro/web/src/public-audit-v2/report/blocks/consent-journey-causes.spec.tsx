import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ConsentJourneyBlock } from "./consent-journey-block.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";

describe("ConsentJourneyBlock", () => {
  afterEach(cleanup);

  it("separates outcome, status and cause in each observation", () => {
    const report = publicAuditReportV2Fixture();
    const base = report.observations[0]!;
    const withCause = { ...base, controlId: "DS-PRIV-02", causeCode: "evidence_sanitization_failed" as const };
    render(<ConsentJourneyBlock report={{ ...report, observations: [base, withCause] }} />);

    const items = screen.getAllByText(/^Observación con perjuicio · Observada/u);
    expect(items[0]).toHaveTextContent(/^Observación con perjuicio · Observada$/u);
    expect(items[1]?.textContent).toMatch(/^Observación con perjuicio · Observada · .+/u);
    expect(items[1]?.textContent).not.toMatch(/perjuicioObservada/u);
  });
});
