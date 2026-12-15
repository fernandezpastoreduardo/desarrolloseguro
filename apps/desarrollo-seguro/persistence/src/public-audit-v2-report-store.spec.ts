import { describe, expect, it, vi } from "vitest";
import { publicAuditV2PersistenceFixture } from "./public-audit-v2-persistence-fixture.js";
import { PostgresPublicAuditV2ReportStore } from "./public-audit-v2-report-store.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const JOB_ID = "123e4567-e89b-42d3-a456-426614174201";
const LEASE_TOKEN = "123e4567-e89b-42d3-a456-426614174202";
const requestedUrl404Context = {
  requestId: "123e4567-e89b-42d3-a456-426614174222",
  targetUrl: "https://audit.example.org/privacy",
  openedTargetUrls: {
    reject: "https://audit.example.org/privacy",
    accept_withdraw: "https://audit.example.org/privacy",
  },
};

function poolReturning(rows: Record<string, unknown>[]) {
  return { query: vi.fn().mockResolvedValue({ rows }) };
}

describe("PostgresPublicAuditV2ReportStore", () => {
  it("validates and publishes the V2 aggregate through the lease-fenced V2 function", async () => {
    const aggregate = publicAuditV2PersistenceFixture({ reportId: REPORT_ID });
    const pool = poolReturning([{ report_id: REPORT_ID }]);
    const store = new PostgresPublicAuditV2ReportStore(pool);
    const stringify = vi.spyOn(JSON, "stringify");

    await expect(store.publishV2UnderLease(JOB_ID, LEASE_TOKEN, aggregate, requestedUrl404Context)).resolves.toBe(REPORT_ID);
    expect(pool.query).toHaveBeenCalledWith(
      "SELECT public.ds_publish_public_audit_report_v2_under_lease($1, $2, $3::jsonb) AS report_id",
      [JOB_ID, LEASE_TOKEN, expect.any(String)],
    );
    const storedAggregate = pool.query.mock.calls[0]?.[1]?.[2] as string;
    expect(Buffer.byteLength(storedAggregate, "utf8")).toBeLessThanOrEqual(16 * 1024 * 1024);
    expect(JSON.parse(storedAggregate)).toEqual(aggregate);
    expect(stringify.mock.calls.some(([value]) => isAggregate(value))).toBe(false);
    stringify.mockRestore();
    expect(JSON.stringify(pool.query.mock.calls)).not.toContain("rawPayload");
  });

  it("rejects malformed, mismatched, or oversized data before SQL", async () => {
    const pool = poolReturning([]);
    const store = new PostgresPublicAuditV2ReportStore(pool);
    const aggregate = publicAuditV2PersistenceFixture({ reportId: REPORT_ID });

    await expect(store.publishV2UnderLease("bad", LEASE_TOKEN, aggregate, requestedUrl404Context))
      .rejects.toThrow("invalid_public_audit_lease_identity");
    await expect(store.publishV2UnderLease(JOB_ID, LEASE_TOKEN, { ...aggregate, extra: true }, requestedUrl404Context))
      .rejects.toThrow("public_audit_published_report_v2_invalid");

    const mismatched = structuredClone(aggregate);
    mismatched.report.runId = "123e4567-e89b-42d3-a456-426614174299";
    await expect(store.publishV2UnderLease(JOB_ID, LEASE_TOKEN, mismatched, requestedUrl404Context))
      .rejects.toThrow("public_audit_published_report_v2_invalid");

    const oversized = structuredClone(aggregate);
    const oversizedText = "\u0000".repeat(3 * 1024 * 1024);
    oversized.report.limitations = [oversizedText];
    const stringify = vi.spyOn(JSON, "stringify");
    await expect(store.publishV2UnderLease(JOB_ID, LEASE_TOKEN, oversized, requestedUrl404Context))
      .rejects.toThrow("public_audit_report_aggregate_too_large");
    expect(stringify.mock.calls.some(([value]) => value === oversized)).toBe(false);
    expect(stringify.mock.calls.some(([value]) => value === oversizedText)).toBe(false);
    stringify.mockRestore();
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("rejects cycles and accessor properties before serialization", async () => {
    const pool = poolReturning([]);
    const store = new PostgresPublicAuditV2ReportStore(pool);
    const cyclic = publicAuditV2PersistenceFixture({ reportId: REPORT_ID });
    cyclic.report.limitations = [cyclic];
    await expect(store.publishV2UnderLease(JOB_ID, LEASE_TOKEN, cyclic, requestedUrl404Context))
      .rejects.toThrow("public_audit_published_report_v2_invalid");

    const withGetter = publicAuditV2PersistenceFixture({ reportId: REPORT_ID });
    Object.defineProperty(withGetter.report, "summaryCode", { get: () => "getter", enumerable: true });
    await expect(store.publishV2UnderLease(JOB_ID, LEASE_TOKEN, withGetter, requestedUrl404Context))
      .rejects.toThrow("public_audit_published_report_v2_invalid");

    let nested: unknown = "leaf";
    for (let depth = 0; depth < 130; depth += 1) nested = [nested];
    const tooDeep = publicAuditV2PersistenceFixture({ reportId: REPORT_ID });
    tooDeep.report.limitations = [nested];
    await expect(store.publishV2UnderLease(JOB_ID, LEASE_TOKEN, tooDeep, requestedUrl404Context))
      .rejects.toThrow("public_audit_published_report_v2_invalid");
    expect(pool.query).not.toHaveBeenCalled();
  });
});

function isAggregate(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Reflect.ownKeys(value).length === 3 &&
    ["run", "captureFacts", "report"].every((key) => Object.hasOwn(value, key));
}
