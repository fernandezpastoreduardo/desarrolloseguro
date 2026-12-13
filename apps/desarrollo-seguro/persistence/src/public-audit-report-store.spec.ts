import { describe, expect, it, vi } from "vitest";
import { parsePublicAuditPublishedReportV1 } from "@desarrolloseguro/core";
import { publicAuditPublishedReportFixture } from "./public-audit-published-report-fixture.js";
import { publicAuditV2PersistenceFixture } from "./public-audit-v2-persistence-fixture.js";
import { PostgresPublicAuditReportStore } from "./public-audit-report-store.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const JOB_ID = "123e4567-e89b-42d3-a456-426614174201";
const LEASE_TOKEN = "123e4567-e89b-42d3-a456-426614174202";

function poolReturning(rows: Record<string, unknown>[]) {
  return { query: vi.fn().mockResolvedValue({ rows }) };
}

function reportRow(report: Record<string, unknown>) {
  return {
    report_id: report.reportId,
    hostname: report.hostname,
    profile_version: report.profileVersion,
    status: report.status,
    completed_at: report.completedAt,
    score_value: 100,
    report_json: report,
    run_json: null,
    capture_facts_json: null,
  };
}

describe("PostgresPublicAuditReportStore", () => {
  it("parses the report before publishing once through the lease-fenced SQL operation", async () => {
    const report = publicAuditPublishedReportFixture();
    const parsed = parsePublicAuditPublishedReportV1(report);
    const pool = poolReturning([{ report_id: REPORT_ID }]);
    const store = new PostgresPublicAuditReportStore(pool);

    await expect(store.publishUnderLease(JOB_ID, LEASE_TOKEN, { ...report, rawPayload: "sensitive" }))
      .rejects.toThrow("public_audit_published_report_invalid");
    await expect(store.publishUnderLease(JOB_ID, LEASE_TOKEN, { ...report, reportId: parsed.reportId.toUpperCase() }))
      .rejects.toThrow("public_audit_published_report_invalid");
    expect(pool.query).not.toHaveBeenCalled();

    await expect(store.publishUnderLease(JOB_ID, LEASE_TOKEN, report)).resolves.toBe(REPORT_ID);
    expect(pool.query).toHaveBeenCalledWith(
      "SELECT public.ds_publish_public_audit_report_under_lease($1, $2, $3::jsonb) AS report_id",
      [JOB_ID, LEASE_TOKEN, JSON.stringify(parsed)],
    );
    expect(JSON.stringify(pool.query.mock.calls)).not.toContain("rawPayload");
  });

  it("publishes a validated V2 aggregate using the processor-owned report UUID", async () => {
    const aggregate = publicAuditV2PersistenceFixture({ reportId: REPORT_ID });
    const pool = poolReturning([{ report_id: REPORT_ID }]);
    const store = new PostgresPublicAuditReportStore(pool);

    await expect(store.publishV2UnderLease(JOB_ID, LEASE_TOKEN, aggregate, {
      causalRuleRefs: [],
      validateCausalGroup: () => { throw new Error("unexpected_causal_group"); },
    }, admissionContext(aggregate.run.deterministicMeasurements.requestId, aggregate.run.hostname)))
      .resolves.toBe(REPORT_ID);

    expect(pool.query).toHaveBeenCalledWith(
      "SELECT public.ds_publish_public_audit_report_v2_under_lease($1, $2, $3::jsonb) AS report_id",
      [JOB_ID, LEASE_TOKEN, expect.any(String)],
    );
    expect(JSON.parse(pool.query.mock.calls[0]?.[1]?.[2] as string)).toEqual(aggregate);
    expect(pool.query.mock.calls[0]?.[1]?.[2]).not.toContain("/requested");
    expect(aggregate.report.reportId).not.toBe(aggregate.run.runId);
  });

  it("rejects an inconsistent V2 aggregate before issuing SQL", async () => {
    const aggregate = publicAuditV2PersistenceFixture({ reportId: REPORT_ID });
    const pool = poolReturning([]);
    const store = new PostgresPublicAuditReportStore(pool);
    aggregate.report.runId = "123e4567-e89b-42d3-a456-426614174299";

    await expect(store.publishV2UnderLease(JOB_ID, LEASE_TOKEN, aggregate, {
      causalRuleRefs: [],
      validateCausalGroup: () => { throw new Error("unexpected_causal_group"); },
    }, admissionContext(aggregate.run.deterministicMeasurements.requestId, aggregate.run.hostname)))
      .rejects.toThrow("public_audit_published_report_v2_invalid");
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("parses rows and rejects divergence between indexed columns and the published JSON", async () => {
    const report = publicAuditPublishedReportFixture();
    const store = new PostgresPublicAuditReportStore(poolReturning([reportRow(report)]));

    await expect(store.readById(REPORT_ID)).resolves.toEqual(parsePublicAuditPublishedReportV1(report));

    const mismatched = new PostgresPublicAuditReportStore(poolReturning([{
      ...reportRow(report),
      hostname: "other.example.com",
    }]));
    await expect(mismatched.readById(REPORT_ID)).rejects.toThrow("public_audit_report_row_invalid");

    const invalidTimestamp = new PostgresPublicAuditReportStore(poolReturning([{
      ...reportRow(report), completed_at: "not-a-date",
    }]));
    await expect(invalidTimestamp.readById(REPORT_ID)).rejects.toThrow("public_audit_report_row_invalid");
  });

  it("returns a privately revalidated V2 aggregate while rejecting missing or inconsistent sidecars", async () => {
    const aggregate = publicAuditV2PersistenceFixture({ reportId: REPORT_ID });
    const row = {
      report_id: REPORT_ID,
      hostname: aggregate.report.hostname,
      profile_version: "public-audit-v1",
      status: aggregate.report.status,
      completed_at: aggregate.report.completedAt,
      score_value: 100,
      report_json: aggregate.report,
      run_json: aggregate.run,
      capture_facts_json: aggregate.captureFacts,
    };
    const store = new PostgresPublicAuditReportStore(poolReturning([row]));

    await expect(store.readById(REPORT_ID)).resolves.toMatchObject({
      contractVersion: "public-audit-stored-aggregate-v2",
      run: aggregate.run,
      captureFacts: aggregate.captureFacts,
      report: aggregate.report,
    });

    const missingFacts = new PostgresPublicAuditReportStore(poolReturning([{ ...row, capture_facts_json: null }]));
    await expect(missingFacts.readById(REPORT_ID)).rejects.toThrow("public_audit_report_row_invalid");

    const wrongRun = new PostgresPublicAuditReportStore(poolReturning([{
      ...row,
      run_json: { ...aggregate.run, runId: "123e4567-e89b-42d3-a456-426614174299" },
    }]));
    await expect(wrongRun.readById(REPORT_ID)).rejects.toThrow("public_audit_report_row_invalid");
  });

  it("uses the dedicated history function and rejects invalid hostname or limits before querying", async () => {
    const report = publicAuditPublishedReportFixture();
    const pool = poolReturning([reportRow(report)]);
    const store = new PostgresPublicAuditReportStore(pool);

    await expect(store.readHistory("audit.example.org")).resolves.toEqual([parsePublicAuditPublishedReportV1(report)]);
    expect(pool.query).toHaveBeenCalledWith(
      "SELECT * FROM public.ds_read_public_audit_history($1, $2)",
      ["audit.example.org", 12],
    );
    await expect(store.readHistory("Audit.example.org")).rejects.toThrow("invalid_public_audit_hostname");
    await expect(store.readHistory("singlelabel")).rejects.toThrow("invalid_public_audit_hostname");
    await expect(store.readHistory("audit.example.org", 13)).rejects.toThrow("invalid_public_audit_history_limit");
    expect(pool.query).toHaveBeenCalledTimes(1);
    expect(pool.query.mock.calls.join(" ")).not.toMatch(/ds_scan_jobs|ds_claim_next_scan|ds_complete_scan/iu);
  });

  it("revalidates V2 history rows and rejects inconsistent sidecars or indexed columns", async () => {
    const aggregate = publicAuditV2PersistenceFixture({ reportId: REPORT_ID });
    const row = {
      report_id: REPORT_ID,
      hostname: aggregate.report.hostname,
      profile_version: "public-audit-v1",
      status: aggregate.report.status,
      completed_at: aggregate.report.completedAt,
      score_value: 100,
      report_json: aggregate.report,
      run_json: aggregate.run,
      capture_facts_json: aggregate.captureFacts,
    };
    const pool = poolReturning([row]);
    const store = new PostgresPublicAuditReportStore(pool);

    await expect(store.readHistory("audit.example.org")).resolves.toEqual([{
      contractVersion: "public-audit-stored-aggregate-v2",
      run: aggregate.run,
      captureFacts: aggregate.captureFacts,
      report: aggregate.report,
    }]);
    expect(pool.query).toHaveBeenCalledWith(
      "SELECT * FROM public.ds_read_public_audit_history($1, $2)",
      ["audit.example.org", 12],
    );

    const missingFactsStore = new PostgresPublicAuditReportStore(poolReturning([{
      ...row,
      capture_facts_json: null,
    }]));
    await expect(missingFactsStore.readHistory("audit.example.org"))
      .rejects.toThrow("public_audit_report_row_invalid");

    const inconsistentColumnsStore = new PostgresPublicAuditReportStore(poolReturning([{
      ...row,
      hostname: "other.example.org",
    }]));
    await expect(inconsistentColumnsStore.readHistory("audit.example.org"))
      .rejects.toThrow("public_audit_report_row_invalid");
  });
});

function admissionContext(requestId: string, hostname: string) {
  const targetUrl = `https://${hostname}/requested`;
  return { requestId, targetUrl, openedTargetUrls: { reject: targetUrl, accept_withdraw: targetUrl } };
}
