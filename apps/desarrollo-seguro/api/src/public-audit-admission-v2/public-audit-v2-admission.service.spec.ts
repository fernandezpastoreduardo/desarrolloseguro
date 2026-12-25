import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { describe, expect, it, vi, type Mock } from "vitest";
import type { PublicAuditV2JobReader, PublicAuditV2RequestQueue } from "./public-audit-v2-admission.tokens.js";
import { PublicAuditV2AdmissionService } from "./public-audit-v2-admission.service.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const snapshot = {
  jobId: JOB, hostname: "example.org", profileVersion: "public-audit-v1", state: "queued",
  queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null, finishedAt: null, progress: null, errorCode: null, failureCategory: null, failureStage: null, reportId: null,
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
  it("enqueues a request without the confirmation field, with the same checks", async () => {
    const { service, queue } = build();
    await expect(service.requestAnalysis("example.org", { targetUrl: body.targetUrl })).resolves.toMatchObject({ hostname: "example.org" });
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
    for (const [host, targetUrl] of [["127.0.0.1", "https://127.0.0.1/"], ["printer.local", "https://printer.local/"],
      ["example.org", "https://other.example.net/"], ["example.org", "https://example.org/admin?x=1"]]) {
      await expect(service.requestAnalysis(host, { targetUrl })).rejects.toMatchObject({ status: 400 });
    }
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
  });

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

  it.each(["localhost", "x.test", "x.localhost", "printer.local", "x.invalid", "x.example", "x.internal", "x.onion", "x.home.arpa"])(
    "rejects reserved hostname %s with hostname_reserved_suffix without touching storage (H6)",
    async (hostInput) => {
      const { service, queue } = build();
      const failure = await service.requestAnalysis(hostInput, body).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(BadRequestException);
      expect(failure).toMatchObject({ message: "hostname_reserved_suffix" });
      expect(queue.enqueue).not.toHaveBeenCalled();
    },
  );

  it("the host «%» rule does not apply to a URL path: %20 in the target URL is refused for its own reason (H6)", async () => {
    const { service, queue } = build();
    const failure = await service.requestAnalysis("example.org", { authorized: true, targetUrl: "https://example.org/%20" })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(BadRequestException);
    expect(failure).toMatchObject({ message: "invalid_public_audit_v2_request" });
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it.each([
    ["ex%41mple.org", "ex%41mple.org"],
    ["example%2Eorg", "example%2Eorg"],
    ["  example%2eorg  ", "example%2eorg"],
  ])("rejects percent-encoded hostname %s with hostname_percent_encoding without touching storage", async (_label, hostInput) => {
    const { service, queue } = build();
    const failure = await service.requestAnalysis(hostInput, body).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(BadRequestException);
    expect(failure).toMatchObject({ message: "hostname_percent_encoding" });
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it.each([
    ["127.0.0.1", "invalid_hostname"],
    ["example.org/path", "invalid_hostname"],
    ["example.org:443", "invalid_hostname"],
    ["example.org..", "invalid_hostname"],
    ["exa mple.org", "invalid_hostname"],
    ["", "invalid_hostname"],
  ])("keeps the admission code %s -> %s for other invalid hostnames", async (hostInput, code) => {
    const { service, queue } = build();
    await expect(service.requestAnalysis(hostInput, body)).rejects.toMatchObject({ status: 400, message: code });
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it.each([
    ["xn--bcher-kva.de", "xn--bcher-kva.de"],
    ["bücher.de", "xn--bcher-kva.de"],
    ["WWW.Example.ORG.", "www.example.org"],
  ])("still accepts valid hostname %s as %s", async (hostInput, canonical) => {
    const { service, queue } = build();
    await expect(service.requestAnalysis(hostInput, { authorized: true, targetUrl: `https://${canonical}/` }))
      .resolves.toMatchObject({ hostname: canonical });
    expect(queue.enqueue).toHaveBeenCalledWith(canonical, `https://${canonical}/`);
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

