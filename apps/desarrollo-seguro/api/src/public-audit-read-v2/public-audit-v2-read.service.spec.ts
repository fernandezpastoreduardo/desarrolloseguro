import { describe, expect, it, vi } from "vitest";
import { BadRequestException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { getPublicAuditCausalRuleRefsV1, parsePublicAuditCaptureDeterministicFactsV2, parsePublicAuditRunV2, parsePublicAuditStoredReportV2 } from "@desarrolloseguro/core";
import { publicAuditStoredAggregateV2Fixture } from "./public-audit-v2-read.fixture.js";
import { PublicAuditV2ReadService } from "./public-audit-v2-read.service.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const HOSTNAME = "example.org";

describe("PublicAuditV2ReadService", () => {
  it("loads and validates one stored V2 report with its row identity", async () => {
    const aggregate = publicAuditStoredAggregateV2Fixture();
    const captureFacts = parsePublicAuditCaptureDeterministicFactsV2(aggregate.captureFacts);
    const run = parsePublicAuditRunV2(aggregate.run, { facts: captureFacts });
    expect(() => parsePublicAuditStoredReportV2(aggregate.report, {
      run,
      causalRuleRefs: getPublicAuditCausalRuleRefsV1("public-audit-fact-grouping-v1"),
    })).not.toThrow();
    const readReportAggregate = vi.fn(async () => aggregate);
    const service = new PublicAuditV2ReadService({ readReportAggregate, readHistory: vi.fn() });

    await expect(service.getReport(REPORT_ID)).resolves.toMatchObject({
      reportId: REPORT_ID,
      hostname: HOSTNAME,
      policyVersion: "public-audit-published-report-v2",
    });
    expect(readReportAggregate).toHaveBeenCalledWith(REPORT_ID);
  });

  it("returns only V2 entries from bounded history and normalizes the requested hostname", async () => {
    const newest = publicAuditStoredAggregateV2Fixture("123e4567-e89b-42d3-a456-426614174202");
    const oldest = publicAuditStoredAggregateV2Fixture();
    const readHistory = vi.fn(async () => [
      newest,
      oldest,
    ]);
    const service = new PublicAuditV2ReadService({ readReportAggregate: vi.fn(), readHistory });

    await expect(service.getHistory("EXAMPLE.ORG.")).resolves.toEqual([
      { reportId: "123e4567-e89b-42d3-a456-426614174202", hostname: HOSTNAME, status: "complete", completedAt: "2026-12-11T10:01:00.000Z", score: 100 },
      { reportId: "123e4567-e89b-42d3-a456-426614174200", hostname: HOSTNAME, status: "complete", completedAt: "2026-12-11T10:01:00.000Z", score: 100 },
    ]);
    expect(readHistory).toHaveBeenCalledWith(HOSTNAME, 12);
  });

  it("rejects malformed identifiers and hostnames before reading storage", async () => {
    const readReportAggregate = vi.fn();
    const readHistory = vi.fn();
    const service = new PublicAuditV2ReadService({ readReportAggregate, readHistory });

    await expect(service.getReport("bad-id")).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.getHistory("localhost")).rejects.toBeInstanceOf(BadRequestException);
    expect(readReportAggregate).not.toHaveBeenCalled();
    expect(readHistory).not.toHaveBeenCalled();
  });

  it("hides V1 rows from the V2 reader and returns not-found for unknown report IDs", async () => {
    const v1 = { policyVersion: "public-audit-published-report-v1" };
    const v1Aggregate = {
      contractVersion: "public-audit-stored-aggregate-v2",
      run: {},
      captureFacts: {},
      report: v1,
    };
    const service = new PublicAuditV2ReadService({
      readReportAggregate: vi.fn(async () => null),
      readHistory: vi.fn(async () => [v1, v1Aggregate]),
    });

    await expect(service.getReport(REPORT_ID)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getHistory(HOSTNAME)).resolves.toEqual([]);

    const v1ReportReader = new PublicAuditV2ReadService({
      readReportAggregate: vi.fn(async () => v1),
      readHistory: vi.fn(),
    });
    await expect(v1ReportReader.getReport(REPORT_ID)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("rejects corrupt, cross-host, and oversized storage responses without exposing their content", async () => {
    const crossHost = publicAuditStoredAggregateV2Fixture();
    (crossHost as { report: Record<string, unknown> }).report = {
      ...(crossHost as { report: Record<string, unknown> }).report,
      hostname: "other.example.org",
    };
    const overLimit = Array.from({ length: 13 }, () => publicAuditStoredAggregateV2Fixture());
    for (const readHistory of [
      vi.fn(async () => [crossHost]),
      vi.fn(async () => overLimit),
      vi.fn(async () => { throw new Error("secret-bearing database message"); }),
    ]) {
      const service = new PublicAuditV2ReadService({ readReportAggregate: vi.fn(), readHistory });
      await expect(service.getHistory(HOSTNAME)).rejects.toBeInstanceOf(ServiceUnavailableException);
    }
  });
});
