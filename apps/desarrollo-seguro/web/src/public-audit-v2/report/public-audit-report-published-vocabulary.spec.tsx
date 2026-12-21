import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicAuditReportFindingsSection } from "./public-audit-report-findings-section.js";
import { PublicAuditReportView } from "./public-audit-report.js";
import { publicAuditReportV2Fixture, type PublicAuditReportV2FixtureMode } from "./public-audit-report-test-fixture.js";
import { legalPresentationReport } from "../test-support/legal-report-fixture.js";
import { findVocabularyViolations } from "../test-support/published-vocabulary.js";

const MODES: readonly PublicAuditReportV2FixtureMode[] = [
  "complete", "incomplete", "grave-cap", "critical-cap", "unknown-destination", "browser-state", "legitimate-interest",
];

describe("published vocabulary of the V2 report", () => {
  afterEach(cleanup);

  it.each(MODES)("fixture «%s» renders without forbidden vocabulary", (mode) => {
    const { container } = render(<PublicAuditReportView report={publicAuditReportV2Fixture(mode)} />);
    const text = container.textContent ?? "";
    expect(text.length).toBeGreaterThan(0);
    const legal = (publicAuditReportV2Fixture(mode).legalConsequences ?? []).length > 0;
    expect(findVocabularyViolations(text, { expectLegalConsequences: legal })).toEqual([]);
  });

  it("legal variant renders the common block exactly once and nothing forbidden", () => {
    const { container } = render(<PublicAuditReportFindingsSection report={legalPresentationReport()} />);
    expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: true })).toEqual([]);
  });
});
