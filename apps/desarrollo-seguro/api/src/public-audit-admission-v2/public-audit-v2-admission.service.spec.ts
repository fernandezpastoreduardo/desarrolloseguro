import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { describe, expect, it, vi, type Mock } from "vitest";
import type { PublicAuditV2JobReader, PublicAuditV2RequestQueue } from "./public-audit-v2-admission.tokens.js";
import { PublicAuditV2AdmissionService } from "./public-audit-v2-admission.service.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const snapshot = {
  jobId: JOB, hostname: "example.org", profileVersion: "public-audit-v1", state: "queued",
  queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null, finishedAt: null, progress: null, errorCode: null, failureCategory: null, reportId: null,
};

type Enqueue = PublicAuditV2RequestQueue["enqueue"];
type ReadJob = PublicAuditV2JobReader["readJob"];

function build(overrides: { enqueue?: Mock<Enqueue>; readJob?: Mock<ReadJob> } = {}) {
  const queue = { enqueue: overrides.enqueue ?? vi.fn<Enqueue>().mockResolvedValue({ outcome: "queued", jobId: JOB }) };
  const jobs = { readJob: overrides.readJob ?? vi.fn<ReadJob>().mockResolvedValue(snapshot) };
  return { queue, jobs, service: new PublicAuditV2AdmissionService(queue, jobs) };
}
const body = { authorized: true, targetUrl: "https://example.org/" };

describe("PublicAuditV2AdmissionService.requestAnalysis", () => {
  it("enqueues a valid authorized request", async () => {
    const { service, queue } = build();
    await expect(service.requestAnalysis("Example.org", body)).resolves.toEqual({
      hostname: "example.org", targetUrl: "https://example.org/", state: "queued", jobId: JOB,
    });
    expect(queue.enqueue).toHaveBeenCalledWith("example.org", "https://example.org/");
  });

  it("returns the active job for a duplicate request", async () => {
    const { service } = build({ enqueue: vi.fn<Enqueue>().mockResolvedValue({ outcome: "running", jobId: JOB }) });
    await expect(service.requestAnalysis("example.org", body)).resolves.toMatchObject({ state: "running", jobId: JOB });
  });

  it.each([
    ["missing authorization", { targetUrl: "https://example.org/" }],
    ["authorized false", { authorized: false, targetUrl: "https://example.org/" }],
    ["extra field", { ...body, profile: "x" }],
    ["array", []],
    ["null", null],
  ])("rejects %s without touching storage", async (_n, input) => {
    const { service, queue } = build();
    await expect(service.requestAnalysis("example.org", input)).rejects.toThrow("analysis_authorization_required");
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("rejects an invalid hostname and a mismatched URL without touching storage", async () => {
    const { service, queue } = build();
    await expect(service.requestAnalysis("127.0.0.1", body)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.requestAnalysis("example.org", { authorized: true, targetUrl: "https://other.org/" })).rejects.toBeInstanceOf(BadRequestException);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("maps capacity to 503 with its public code", async () => {
    const { service } = build({ enqueue: vi.fn<Enqueue>().mockResolvedValue({ outcome: "capacity_reached" }) });
    await expect(service.requestAnalysis("example.org", body)).rejects.toMatchObject({ message: "public_audit_v2_capacity_reached" });
  });

  it.each([
    ["invalid_public_audit_admission", BadRequestException, "invalid_public_audit_admission"],
    ["public_audit_domain_unavailable", ConflictException, "public_audit_domain_unavailable"],
  ])("maps SQL rejection %s", async (sqlMessage, _type, publicCode) => {
    const { service } = build({ enqueue: vi.fn<Enqueue>().mockRejectedValue(new Error(sqlMessage)) });
    await expect(service.requestAnalysis("example.org", body)).rejects.toMatchObject({ message: publicCode });
  });

  it("hides storage failures behind a safe 503", async () => {
    const { service } = build({ enqueue: vi.fn<Enqueue>().mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.1")) });
    const error = await service.requestAnalysis("example.org", body).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as Error).message).toBe("development_security_unavailable");
  });

  it("rejects an admission response without a job id", async () => {
    const { service } = build({ enqueue: vi.fn<Enqueue>().mockResolvedValue({ outcome: "queued" }) });
    await expect(service.requestAnalysis("example.org", body)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe("PublicAuditV2AdmissionService.getJob", () => {
  it("returns the validated snapshot", async () => {
    const { service } = build();
    await expect(service.getJob("example.org", JOB)).resolves.toMatchObject({ jobId: JOB, state: "queued" });
  });

  it("answers 404 for a missing job and 400 for a bad id", async () => {
    const { service } = build({ readJob: vi.fn<ReadJob>().mockResolvedValue(null) });
    await expect(service.getJob("example.org", JOB)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getJob("example.org", "nope")).rejects.toBeInstanceOf(BadRequestException);
  });

  it("answers 503 for an invalid stored row instead of leaking it", async () => {
    const { service } = build({ readJob: vi.fn<ReadJob>().mockResolvedValue({ ...snapshot, state: "bogus" }) });
    await expect(service.getJob("example.org", JOB)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

