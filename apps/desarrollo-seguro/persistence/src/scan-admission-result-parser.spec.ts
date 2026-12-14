import { describe, expect, it } from "vitest";
import { parseScanAdmission } from "./scan-admission-result-parser.js";

describe("parseScanAdmission", () => {
  it.each([
    [{ outcome: "cached", entity_id: "report-id" }, { kind: "cached", reportId: "report-id" }],
    [{ outcome: "queued", entity_id: "job-id" }, { kind: "queued", jobId: "job-id" }],
    [{ outcome: "running", entity_id: "job-id" }, { kind: "running", jobId: "job-id" }],
    [{ outcome: "rate_limited", entity_id: null }, { kind: "rate_limited" }],
    [{ outcome: "rate_limited", entity_id: "ignored-id" }, { kind: "rate_limited" }],
    [{ outcome: "capacity_reached", entity_id: null }, { kind: "capacity_reached" }],
    [{ outcome: "capacity_reached", entity_id: "ignored-id" }, { kind: "capacity_reached" }],
    [{ outcome: "unavailable", entity_id: null }, { kind: "unavailable" }],
    [{ outcome: "unavailable", entity_id: "ignored-id" }, { kind: "unavailable" }],
  ])("maps valid admission row %#", (row, expected) => {
    expect(parseScanAdmission(row)).toEqual(expected);
  });

  it("keeps the missing-row diagnostic", () => {
    expect(() => parseScanAdmission(undefined)).toThrow("scan_admission_result_missing");
  });

  it.each([
    { outcome: "cached", entity_id: null },
    { outcome: "cached", entity_id: "" },
    { outcome: "queued", entity_id: null },
    { outcome: "queued", entity_id: "" },
    { outcome: "running", entity_id: null },
    { outcome: "running", entity_id: "" },
    { outcome: "unknown", entity_id: null },
  ])("rejects invalid admission row %#", (row) => {
    expect(() => parseScanAdmission(row)).toThrow("invalid_scan_admission_result");
  });
});
