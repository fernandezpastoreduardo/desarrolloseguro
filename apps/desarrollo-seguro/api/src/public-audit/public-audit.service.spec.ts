import { BadRequestException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { parsePublicAuditCaptureDeterministicFactsV2, parsePublicAuditRunV2, parsePublicAuditStoredReportV2 } from "@desarrolloseguro/core";
import { describe, expect, it, vi } from "vitest";
import { PublicAuditService, type PublicAuditJobReader, type PublicAuditJobSnapshot, type PublicAuditReportReader, type PublicAuditRequestQueue, type PublicAuditTargetValidator } from "./public-audit.service.js";
import { publicAuditReportFixture } from "./public-audit.fixtures.js";
import { publicAuditStoredAggregateV2Fixture } from "./public-audit-v2-read-fixture.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const JOB_ID = "123e4567-e89b-42d3-a456-426614174123";
const target = "https://example.org/";

function snapshot(overrides: Partial<PublicAuditJobSnapshot> = {}): PublicAuditJobSnapshot {
  return {
    hostname: "example.org", jobId: JOB_ID, profileVersion: "public-audit-v1", state: "queued",
    queuedAt: "2026-12-10T12:00:00.000Z", startedAt: null, checkedAt: "2026-12-10T12:00:00.000Z",
    progress: null, reportId: null, errorCode: null, ...overrides,
  };
}

function service(overrides: {
  queue?: Partial<PublicAuditRequestQueue>;
  jobs?: Partial<PublicAuditJobReader>;
  reports?: Partial<PublicAuditReportReader>;
} = {}) {
  const queue: PublicAuditRequestQueue = { enqueue: vi.fn().mockResolvedValue({ outcome: "queued", jobId: JOB_ID }), ...overrides.queue };
  const jobs: PublicAuditJobReader = { readJob: vi.fn().mockResolvedValue(snapshot()), ...overrides.jobs };
  const reports: PublicAuditReportReader = {
    readPublicAuditReport: vi.fn().mockResolvedValue(publicAuditReportFixture()),
    readPublicAuditHistory: vi.fn().mockResolvedValue([publicAuditReportFixture()]),
    ...overrides.reports,
  };
  const targets: PublicAuditTargetValidator = { validate: vi.fn().mockReturnValue(target) };
  return { service: new PublicAuditService(queue, jobs, reports, targets), queue, jobs, reports, targets };
}

describe("PublicAuditService", () => {
  it("returns only a safe projection for a job scoped to the requested hostname", async () => {
    const jobs = { readJob: vi.fn().mockResolvedValue(snapshot({ state: "running", startedAt: "2026-12-10T12:01:00.000Z", progress: { stage: "target_resolution", code: "started" } })) };
    const { service: subject } = service({ jobs });
    await expect(subject.getAnalysis("EXAMPLE.ORG.", JOB_ID)).resolves.toMatchObject({
      hostname: "example.org", state: "running", progress: { stage: "target_resolution", code: "started" },
    });
  });

  it("preserves the first start time for a queued job re-enqueued after lease expiry", async () => {
    const jobs = { readJob: vi.fn().mockResolvedValue(snapshot({
      state: "queued",
      startedAt: "2026-12-10T12:02:00.000Z",
      checkedAt: "2026-12-10T12:03:00.000Z",
      progress: null,
    })) };
    const { service: subject } = service({ jobs });

    await expect(subject.getAnalysis("example.org", JOB_ID)).resolves.toMatchObject({
      state: "queued",
      startedAt: "2026-12-10T12:02:00.000Z",
      checkedAt: "2026-12-10T12:03:00.000Z",
      progress: null,
    });
  });

  it("returns not found when a job is absent or not bound to the host", async () => {
    const { service: subject } = service({ jobs: { readJob: vi.fn().mockResolvedValue(null) } });
    await expect(subject.getAnalysis("example.org", JOB_ID)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("rejects malformed identifiers before calling the reader", async () => {
    const { service: subject, jobs } = service();
    await expect(subject.getAnalysis("example.org", "bad")).rejects.toMatchObject({ response: { message: "invalid_public_audit_id" } });
    await expect(subject.getReport("bad")).rejects.toMatchObject({ response: { message: "invalid_public_audit_id" } });
    expect(jobs.readJob).not.toHaveBeenCalled();
  });

  it("reads and validates the dedicated published report", async () => {
    const { service: subject, reports } = service();
    await expect(subject.getReport(REPORT_ID)).resolves.toMatchObject({ reportId: REPORT_ID, hostname: "example.org" });
    expect(reports.readPublicAuditReport).toHaveBeenCalledWith(REPORT_ID, ["requested_url_unavailable_404_v1"]);
  });

  it("returns only the validated V2 report from its internal stored aggregate", async () => {
    const aggregate = publicAuditStoredAggregateV2Fixture();
    const captureFacts = parsePublicAuditCaptureDeterministicFactsV2(aggregate.captureFacts);
    const run = parsePublicAuditRunV2(aggregate.run, { facts: captureFacts });
    parsePublicAuditStoredReportV2(aggregate.report, { run, causalRuleRefs: ["requested_url_unavailable_404_v1"] });
    const { service: subject, reports } = service({
      reports: { readPublicAuditReport: vi.fn().mockResolvedValue(aggregate) },
    });

    const response = await subject.getReport(REPORT_ID);
    expect(response).toMatchObject({
      policyVersion: "public-audit-published-report-v2",
      reportId: REPORT_ID,
      profileVersion: "public-audit-v1",
    });
    expect(response).not.toHaveProperty("run");
    expect(response).not.toHaveProperty("captureFacts");
    expect(reports.readPublicAuditReport).toHaveBeenCalledWith(REPORT_ID, ["requested_url_unavailable_404_v1"]);
  });

  it("projects mixed V1 and V2 history into the same bounded summary contract", async () => {
    const v2 = publicAuditStoredAggregateV2Fixture("123e4567-e89b-42d3-a456-426614174201");
    const v1 = publicAuditReportFixture();
    const { service: subject } = service({
      reports: { readPublicAuditHistory: vi.fn().mockResolvedValue([v1, v2]) },
    });

    await expect(subject.getHistory("example.org")).resolves.toEqual([
      {
        reportId: REPORT_ID,
        hostname: "example.org",
        profileVersion: "public-audit-v1",
        status: "complete",
        completedAt: "2026-12-10T12:00:00.000Z",
        score: 100,
      },
      {
        reportId: "123e4567-e89b-42d3-a456-426614174201",
        hostname: "example.org",
        profileVersion: "public-audit-v1",
        status: "complete",
        completedAt: "2026-12-11T10:01:00.000Z",
        score: 100,
      },
    ]);
  });

  it("projects up to twelve exact-host reports as history summaries", async () => {
    const report = publicAuditReportFixture() as Record<string, unknown>;
    const { service: subject, reports } = service({ reports: { readPublicAuditHistory: vi.fn().mockResolvedValue([report]) } });
    await expect(subject.getHistory("example.org")).resolves.toEqual([{
      reportId: REPORT_ID, hostname: "example.org", profileVersion: "public-audit-v1", status: "complete",
      completedAt: "2026-12-10T12:00:00.000Z", score: 100,
    }]);
    expect(reports.readPublicAuditHistory).toHaveBeenCalledWith("example.org", 12, ["requested_url_unavailable_404_v1"]);
  });

  it("maps storage and invalid stored reports to stable unavailable errors", async () => {
    const { service: failedRead } = service({ reports: { readPublicAuditReport: vi.fn().mockRejectedValue(new Error("secret")) } });
    await expect(failedRead.getReport(REPORT_ID)).rejects.toMatchObject({ response: { message: "public_audit_storage_unavailable" } });
    const { service: invalidRead } = service({ reports: { readPublicAuditReport: vi.fn().mockResolvedValue({ reportId: REPORT_ID }) } });
    await expect(invalidRead.getReport(REPORT_ID)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("rejects malformed admission bodies without calling the queue", async () => {
    const { service: subject, queue } = service();
    await expect(subject.requestAnalysis("example.org", { authorized: true, targetUrl: target, profile: "public-audit-v1" })).rejects.toBeInstanceOf(BadRequestException);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("maps explicit admission capacity to a safe unavailable response", async () => {
    const { service: atCapacity, queue } = service({ queue: { enqueue: vi.fn().mockResolvedValue({ outcome: "capacity_reached" }) } });
    await expect(atCapacity.requestAnalysis("example.org", { authorized: true, targetUrl: target })).rejects.toMatchObject({ response: { message: "public_audit_capacity_reached" } });
    expect(queue.enqueue).toHaveBeenCalledWith("example.org", target);
  });
});
