import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { describe, expect, it } from "vitest";
import { getLegalReportCommonFacts } from "./public-audit-report-legal-common-facts.js";
import { publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";

const REF_A = "123e4567-e89b-42d3-a456-426614174301";
const REF_B = "123e4567-e89b-42d3-a456-426614174302";
const EARLY = "2026-12-09T08:00:00.000Z";
const LATE = "2026-12-10T10:00:00.000Z";

function reportWith(findings: Array<{ classification: string; evidenceRefs: string[] }>, evidence: Array<Record<string, unknown>>) {
  const base = publicAuditReportV2Fixture("complete");
  return {
    ...base,
    findings: findings.map((finding, index) => ({ ...base.findings[0], findingId: `finding-${index}`, ...finding })),
    evidence,
  } as unknown as PublicAuditPublishedReportV2;
}

describe("legal report common facts", () => {
  it("takes the earliest observation of the cited legal evidence and the unique legal refs only", () => {
    const report = reportWith(
      [
        { classification: "legal", evidenceRefs: [REF_A, REF_B] },
        { classification: "legal", evidenceRefs: [REF_B] },
        { classification: "technical", evidenceRefs: [REF_A, "123e4567-e89b-42d3-a456-426614174399"] },
      ],
      [
        { evidenceRef: REF_A, observedAt: LATE },
        { evidenceRef: REF_B, observedAt: EARLY },
        { evidenceRef: "123e4567-e89b-42d3-a456-426614174399", observedAt: "2026-01-01T00:00:00.000Z" },
      ],
    );
    const facts = getLegalReportCommonFacts(report);
    expect(facts.evidenceRefs).toEqual([REF_A, REF_B]);
    expect(facts.observation).toEqual({ instant: EARLY, source: "evidence" });
    expect(facts.methodology).toEqual({ rulesVersion: report.deterministicRulesVersion, rubricVersion: report.rubricVersion });
  });

  it("falls back to the audit completion date, labelled as such, when no cited evidence has an observation date", () => {
    const report = reportWith([{ classification: "legal", evidenceRefs: [REF_A] }], [{ evidenceRef: REF_A }]);
    expect(getLegalReportCommonFacts(report).observation).toEqual({ instant: report.completedAt, source: "audit_completion" });
  });

  it("reports no legal references and no observation date, instead of inventing one, when there is no legal finding and no completion date", () => {
    const report = { ...reportWith([{ classification: "technical", evidenceRefs: [REF_A] }], []), completedAt: null } as unknown as PublicAuditPublishedReportV2;
    expect(getLegalReportCommonFacts(report)).toMatchObject({ observation: null, evidenceRefs: [] });
  });
});
