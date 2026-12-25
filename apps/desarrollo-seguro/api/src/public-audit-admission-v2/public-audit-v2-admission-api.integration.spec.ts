import "reflect-metadata";
import { Module, type INestApplication } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { NestFactory } from "@nestjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2AdmissionController } from "./public-audit-v2-admission.controller.js";
import { PublicAuditV2AdmissionService } from "./public-audit-v2-admission.service.js";
import { PublicAuditV2OriginQuota } from "./public-audit-v2-origin-quota.js";
import {
  PUBLIC_AUDIT_V2_JOB_READER,
  PUBLIC_AUDIT_V2_REQUEST_QUEUE,
  type PublicAuditV2Admission,
} from "./public-audit-v2-admission.tokens.js";

const API = "api/desarrollo-seguro/v1/public-audit-v2";
const JOB = "11111111-1111-4111-8111-111111111111";
const queue = { enqueue: vi.fn<(h: string, u: string) => Promise<PublicAuditV2Admission>>() };
const jobs = { readJob: vi.fn<(h: string, j: string) => Promise<unknown | null>>() };

@Module({
  controllers: [PublicAuditV2AdmissionController],
  providers: [
    { provide: PUBLIC_AUDIT_V2_REQUEST_QUEUE, useValue: queue },
    { provide: PUBLIC_AUDIT_V2_JOB_READER, useValue: jobs },
    PublicAuditV2AdmissionService,
    PublicAuditV2OriginQuota,
  ],
})
class AdmissionHttpTestModule {}

Reflect.defineMetadata(GUARDS_METADATA, [], PublicAuditV2AdmissionController);
Reflect.defineMetadata("design:paramtypes", [PublicAuditV2AdmissionService, PublicAuditV2OriginQuota], PublicAuditV2AdmissionController);

const post = (base: string, host: string, body: unknown) =>
  fetch(`${base}/${API}/domains/${host}/analysis-requests`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });

describe("public audit V2 admission API over HTTP", () => {
  let app: INestApplication;
  afterEach(async () => {
    if (app) await app.close();
    vi.resetAllMocks();
  });
  async function start(): Promise<string> {
    app = await NestFactory.create(AdmissionHttpTestModule, { logger: false });
    app.setGlobalPrefix("api/desarrollo-seguro/v1");
    await app.listen(0, "127.0.0.1");
    return app.getUrl();
  }

  it("admits a request with the former confirmation field and reports the queued job through the whole flow", async () => {
    queue.enqueue.mockResolvedValue({ outcome: "queued", jobId: JOB });
    jobs.readJob.mockResolvedValue({
      jobId: JOB, hostname: "example.org", profileVersion: "public-audit-v1", state: "queued",
      queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null, finishedAt: null, progress: null, errorCode: null, failureCategory: null, reportId: null,
    });
    const base = await start();

    const created = await post(base, "example.org", { authorized: true, targetUrl: "https://example.org/" });
    expect(created.status, await created.clone().text()).toBe(202);
    expect(created.headers.get("cache-control")).toBe("no-store");
    const admitted = await created.json() as { jobId: string };
    expect(admitted).toEqual({ hostname: "example.org", targetUrl: "https://example.org/", state: "queued", jobId: JOB });

    const status = await fetch(`${base}/${API}/domains/example.org/jobs/${admitted.jobId}`);
    expect(status.status).toBe(200);
    expect(status.headers.get("cache-control")).toBe("no-store");
    await expect(status.json()).resolves.toMatchObject({ jobId: JOB, state: "queued", progress: null, reportId: null });
  });

  it("one origin cannot fill the queue: its fourth recent queued analysis gets 429 with Retry-After", async () => {
    let next = 0;
    queue.enqueue.mockImplementation(async () => ({ outcome: "queued", jobId: `11111111-1111-4111-8111-11111111111${next++}` }));
    const base = await start();
    for (const host of ["a.example.org", "b.example.org", "c.example.org"]) {
      expect((await post(base, host, { targetUrl: `https://${host}/` })).status).toBe(202);
    }
    const blocked = await post(base, "d.example.org", { targetUrl: "https://d.example.org/" });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(queue.enqueue).toHaveBeenCalledTimes(3);
  });

  it("a request answered with an already finished report does not use the origin quota", async () => {
    queue.enqueue.mockResolvedValue({ outcome: "complete", jobId: JOB });
    const base = await start();
    for (let i = 0; i < 5; i += 1) expect((await post(base, "example.org", { targetUrl: "https://example.org/" })).status).toBe(202);
  });

  it("rejects bad bodies and hostnames before touching storage", async () => {
    const base = await start();
    const noAuth = await post(base, "example.org", { authorized: false, targetUrl: "https://example.org/" });
    expect(noAuth.status).toBe(400);
    expect(await noAuth.text()).toContain("analysis_authorization_required");
    expect((await post(base, "example.org", { authorized: true, targetUrl: "https://example.org/x?y=1" })).status).toBe(400);
    expect((await post(base, "127.0.0.1", { authorized: true, targetUrl: "https://127.0.0.1/" })).status).toBe(400);
    expect((await post(base, "example.org", { targetUrl: "https://example.org/x?y=1" })).status).toBe(400);
    expect((await post(base, "127.0.0.1", { targetUrl: "https://127.0.0.1/" })).status).toBe(400);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("admits a request that carries no confirmation field", async () => {
    queue.enqueue.mockResolvedValue({ outcome: "queued", jobId: JOB });
    const created = await post(await start(), "example.org", { targetUrl: "https://example.org/" });
    expect(created.status, await created.clone().text()).toBe(202);
    expect(queue.enqueue).toHaveBeenCalledWith("example.org", "https://example.org/");
  });

  it.each([
    "application/x-www-form-urlencoded",
    "text/plain",
    "multipart/form-data; boundary=x",
    undefined,
  ])("refuses a request another site can send without preflight (content type %s)", async (contentType) => {
    queue.enqueue.mockResolvedValue({ outcome: "queued", jobId: JOB });
    const base = await start();
    const response = await fetch(`${base}/${API}/domains/example.org/analysis-requests`, {
      method: "POST",
      headers: contentType === undefined ? {} : { "Content-Type": contentType },
      body: new TextEncoder().encode("targetUrl=https%3A%2F%2Fexample.org%2F"),
    });
    expect(response.status).toBe(415);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("accepts a JSON content type with parameters", async () => {
    queue.enqueue.mockResolvedValue({ outcome: "queued", jobId: JOB });
    const response = await fetch(`${await start()}/${API}/domains/example.org/analysis-requests`, {
      method: "POST",
      headers: { "Content-Type": "Application/JSON; charset=utf-8" },
      body: JSON.stringify({ targetUrl: "https://example.org/" }),
    });
    expect(response.status).toBe(202);
  });

  it("maps capacity, unknown jobs, bad ids and invalid stored rows without leaking details", async () => {
    const base = await start();
    queue.enqueue.mockResolvedValue({ outcome: "capacity_reached" });
    const full = await post(base, "example.org", { authorized: true, targetUrl: "https://example.org/" });
    expect(full.status).toBe(503);
    expect(await full.text()).toContain("public_audit_v2_capacity_reached");

    jobs.readJob.mockResolvedValue(null);
    expect((await fetch(`${base}/${API}/domains/example.org/jobs/${JOB}`)).status).toBe(404);
    expect((await fetch(`${base}/${API}/domains/example.org/jobs/not-a-uuid`)).status).toBe(400);

    jobs.readJob.mockResolvedValue({ jobId: JOB, state: "bogus", secret: "stack trace" });
    const broken = await fetch(`${base}/${API}/domains/example.org/jobs/${JOB}`);
    expect(broken.status).toBe(503);
    expect(await broken.text()).not.toContain("stack trace");
  });
});
