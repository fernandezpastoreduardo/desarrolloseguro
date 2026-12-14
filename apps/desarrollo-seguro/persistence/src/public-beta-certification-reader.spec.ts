import { describe, expect, it } from "vitest";
import {
  parsePublicBetaCertification,
  publicBetaCertificationColumns,
} from "./public-beta-certification-reader.js";

describe("public beta certification reader", () => {
  it.each(["reports", "ds_scan_runs"] as const)("projects the unchanged public fields for %s", (alias) => {
    const sql = publicBetaCertificationColumns(alias);
    expect(sql).toContain(`c.hostname = ${alias}.hostname AND c.policy_version = 'beta-0.1'`);
    expect(sql.match(/AS certification_/g)).toHaveLength(5);
    expect(sql).toContain("AS certification_state");
    expect(sql).toContain("AS certification_assessment_status");
    expect(sql).toContain("AS certification_assessment");
    expect(sql).toContain("AS certification_last_checked_at");
    expect(sql).toContain("AS certification_report_id");
  });

  it.each([null, undefined])("returns no certification when the row has no state (%s)", (state) => {
    expect(parsePublicBetaCertification({ certification_state: state })).toBeNull();
  });

  it("maps a valid certification row without changing its public shape", () => {
    const checkedAt = new Date("2026-11-30T03:00:00.000Z");
    expect(parsePublicBetaCertification({
      certification_state: "active",
      certification_assessment_status: "eligible",
      certification_assessment: { score: 96 },
      certification_last_checked_at: checkedAt,
      certification_report_id: "report-123",
    })).toEqual({
      policyVersion: "beta-0.1",
      state: "active",
      latestAssessmentStatus: "eligible",
      score: 96,
      lastCheckedAt: checkedAt,
      certifiedReportId: "report-123",
    });
  });

  it("preserves a null score and absent certified report id", () => {
    expect(parsePublicBetaCertification({
      certification_state: "pending",
      certification_assessment_status: "pending",
      certification_assessment: { score: null },
      certification_last_checked_at: new Date("2026-11-30T03:00:00.000Z"),
      certification_report_id: null,
    })).toMatchObject({ score: null, certifiedReportId: null });
  });

  it.each([
    { certification_state: "unknown" },
    { certification_state: "active", certification_assessment_status: "unknown" },
    { certification_state: "active", certification_assessment_status: "eligible", certification_last_checked_at: "today" },
    { certification_state: "active", certification_assessment_status: "eligible", certification_assessment: null },
    { certification_state: "active", certification_assessment_status: "eligible", certification_assessment: { score: "96" } },
  ])("rejects malformed certification data", (row) => {
    expect(() => parsePublicBetaCertification(row)).toThrow("invalid_public_report_row");
  });
});
