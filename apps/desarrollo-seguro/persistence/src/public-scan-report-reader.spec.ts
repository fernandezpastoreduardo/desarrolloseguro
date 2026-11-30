import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PostgresPublicScanReportReader } from "./public-scan-report-reader.js";
import type { PublicScanReport } from "./scan-store.js";

function makeReader(rows: Record<string, unknown>[] = []) {
  const query = vi.fn().mockResolvedValue({ rows });
  const mapRow = vi.fn((row: Record<string, unknown>) => row as unknown as PublicScanReport);
  const reader = new PostgresPublicScanReportReader({ query } as unknown as Pool, mapRow);
  return { reader, query, mapRow };
}

describe("PostgresPublicScanReportReader", () => {
  it("reads one non opted-out public report by id and delegates row mapping", async () => {
    const row = { report_id: "report-1" };
    const { reader, query, mapRow } = makeReader([row]);

    await expect(reader.readById("report-1")).resolves.toBe(row);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("WHERE reports.id = $1::uuid"), ["report-1"]);
    const [sql] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("domains.opted_out_at IS NULL");
    expect(sql).toContain("ds_public_check_results");
    expect(sql).toContain("ds_scan_privacy_assessments");
    expect(sql).toContain("ds_scan_legal_cookie_findings");
    expect(mapRow).toHaveBeenCalledExactlyOnceWith(row);
  });

  it("returns null for a missing public report without invoking the mapper", async () => {
    const { reader, query, mapRow } = makeReader();

    await expect(reader.readById("missing-report")).resolves.toBeNull();
    expect(query).toHaveBeenCalledOnce();
    expect(mapRow).not.toHaveBeenCalled();
  });

  it("reads public history in descending completion order with the requested bounded limit", async () => {
    const rows = [{ report_id: "newer" }, { report_id: "older" }];
    const { reader, query, mapRow } = makeReader(rows);

    await expect(reader.readHistory("example.net", 7)).resolves.toEqual(rows);
    const [sql, parameters] = query.mock.calls[0] as [string, unknown[]];
    expect(parameters).toEqual(["example.net", 7]);
    expect(sql).toContain("reports.profile_version IN ('domain-v1', 'domain-v2', 'domain-v3', 'domain-v4')");
    expect(sql).toContain("domains.opted_out_at IS NULL");
    expect(sql).toContain("ORDER BY reports.completed_at DESC");
    expect(sql).toContain("LIMIT $2");
    expect(mapRow).toHaveBeenCalledTimes(2);
    expect(mapRow).toHaveBeenNthCalledWith(1, rows[0]);
    expect(mapRow).toHaveBeenNthCalledWith(2, rows[1]);
  });

  it.each([0, -1, 13, 1.5, Number.NaN])("rejects invalid history limit %s before querying", async (limit) => {
    const { reader, query } = makeReader();

    await expect(reader.readHistory("example.net", limit)).rejects.toThrow("invalid_public_history_limit");
    expect(query).not.toHaveBeenCalled();
  });
});
