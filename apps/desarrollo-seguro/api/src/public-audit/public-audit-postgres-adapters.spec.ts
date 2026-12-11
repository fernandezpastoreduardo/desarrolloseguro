import { BadRequestException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import {
  PostgresPublicAuditJobReaderAdapter,
  PostgresPublicAuditReportReaderAdapter,
  PostgresPublicAuditRequestQueueAdapter,
  PublicAuditTargetUrlValidator,
} from "./public-audit-postgres-adapters.js";

const JOB_ID = "123e4567-e89b-42d3-a456-426614174123";
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";

describe("public audit PostgreSQL adapters", () => {
  it("admits through the dedicated public audit function only", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ outcome: "queued", job_id: JOB_ID }] });
    const queue = new PostgresPublicAuditRequestQueueAdapter({ query } as never);

    await expect(queue.enqueue("example.org", "https://example.org/")).resolves.toEqual({
      outcome: "queued", jobId: JOB_ID,
    });
    expect(query).toHaveBeenCalledWith(
      "SELECT outcome, job_id FROM public.ds_enqueue_public_audit($1, $2)",
      ["example.org", "https://example.org/"],
    );
  });

  it("keeps capacity rejection distinct and rejects malformed admission responses", async () => {
    const capacity = new PostgresPublicAuditRequestQueueAdapter({
      query: vi.fn().mockResolvedValue({ rows: [{ outcome: "capacity_reached", job_id: null }] }),
    } as never);
    await expect(capacity.enqueue("example.org", "https://example.org/")).resolves.toEqual({ outcome: "capacity_reached" });

    const invalid = new PostgresPublicAuditRequestQueueAdapter({
      query: vi.fn().mockResolvedValue({ rows: [{ outcome: "queued", job_id: "not-an-id" }] }),
    } as never);
    await expect(invalid.enqueue("example.org", "https://example.org/"))
      .rejects.toThrow("public_audit_admission_response_invalid");
  });

  it("projects only the dedicated job snapshot fields and adds a read timestamp", async () => {
    const store = {
      readJob: vi.fn().mockResolvedValue({
        hostname: "example.org", jobId: JOB_ID, profileVersion: "public-audit-v1", state: "running",
        queuedAt: "2026-12-11T10:00:00.000Z", startedAt: "2026-12-11T10:00:01.000Z",
        finishedAt: null, errorCode: null, progress: { stage: "capture", code: "started" }, reportId: null,
      }),
    };
    const jobs = new PostgresPublicAuditJobReaderAdapter(store as never, () => new Date("2026-12-11T10:00:02.000Z"));

    await expect(jobs.readJob("example.org", JOB_ID)).resolves.toEqual({
      hostname: "example.org", jobId: JOB_ID, profileVersion: "public-audit-v1", state: "running",
      queuedAt: "2026-12-11T10:00:00.000Z", startedAt: "2026-12-11T10:00:01.000Z",
      checkedAt: "2026-12-11T10:00:02.000Z", progress: { stage: "capture", code: "started" },
      reportId: null, errorCode: null,
    });
    expect(store.readJob).toHaveBeenCalledWith("example.org", JOB_ID);
  });

  it("reads reports and exact-host history only through the dedicated report store", async () => {
    const store = { readById: vi.fn().mockResolvedValue({ reportId: REPORT_ID }), readHistory: vi.fn().mockResolvedValue([]) };
    const reports = new PostgresPublicAuditReportReaderAdapter(store as never);

    const causalRuleRefs = ["catalogued-rule-v1"];
    await expect(reports.readPublicAuditReport(REPORT_ID, causalRuleRefs)).resolves.toEqual({ reportId: REPORT_ID });
    await expect(reports.readPublicAuditHistory("example.org", 12, causalRuleRefs)).resolves.toEqual([]);
    expect(store.readById).toHaveBeenCalledWith(REPORT_ID, causalRuleRefs);
    expect(store.readHistory).toHaveBeenCalledWith("example.org", 12, causalRuleRefs);
  });

  it("canonicalizes the domain root and rejects path, query, fragment, and mismatched hosts", () => {
    const targets = new PublicAuditTargetUrlValidator();
    expect(targets.validate("https://Example.org/", "example.org"))
      .toBe("https://example.org/");
    expect(() => targets.validate("https://other.example.net/", "example.org"))
      .toThrow(BadRequestException);
    expect(() => targets.validate("https://example.org/privacy", "example.org"))
      .toThrow(BadRequestException);
    expect(() => targets.validate("https://example.org/?token=secret", "example.org"))
      .toThrow(BadRequestException);
    expect(() => targets.validate("https://example.org/#section", "example.org"))
      .toThrow(BadRequestException);
  });
});
