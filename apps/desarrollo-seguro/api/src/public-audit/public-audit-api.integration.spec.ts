import "reflect-metadata";
import { Controller, Module, type INestApplication } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { NestFactory } from "@nestjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicScanRateLimitGuard } from "../public-scan/public-scan-rate-limit.js";
import { PublicScanRateLimiter } from "../public-scan/public-scan-rate-limiter.js";
import { PublicAuditController } from "./public-audit.controller.js";
import {
  PublicAuditService,
  type PublicAuditJobSnapshot,
} from "./public-audit.service.js";
import { publicAuditReportFixture } from "./public-audit.fixtures.js";
import { publicAuditStoredAggregateV2Fixture } from "./public-audit-v2-read-fixture.js";
import { PostgresPublicAuditReportReaderAdapter } from "./public-audit-postgres-adapters.js";

const PREFIX = "api/desarrollo-seguro/v1/public-audit";
const HOST = "example.org";
const JOB_ID = "123e4567-e89b-42d3-a456-426614174123";
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const TARGET_URL = "https://example.org/";
const timestamp = "2026-12-10T12:00:00.000Z";
const ORIGIN_RATE_LIMIT = 60;

describe("public audit API over HTTP", () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.restoreAllMocks();
  });

  it("admits, reports status, serves a parsed report and exact-host history without caching", async () => {
    const report = publicAuditReportFixture();
    let job: PublicAuditJobSnapshot = {
      hostname: HOST, jobId: JOB_ID, profileVersion: "public-audit-v1", state: "queued",
      queuedAt: timestamp, startedAt: null, checkedAt: timestamp, progress: null,
      reportId: null, errorCode: null,
    };
    const queue = { enqueue: vi.fn().mockImplementation(async () => {
      job = { ...job, state: "complete", startedAt: timestamp, reportId: REPORT_ID };
      return { outcome: "queued" as const, jobId: JOB_ID };
    }) };
    const jobs = { readJob: vi.fn(async () => job) };
    const reports = {
      readPublicAuditReport: vi.fn(async () => report),
      readPublicAuditHistory: vi.fn(async () => [report]),
    };
    const targets = { validate: vi.fn(() => TARGET_URL) };
    app = await createApp({ queue, jobs, reports, targets });
    const base = await app.getUrl();

    const admission = await fetch(`${base}/${PREFIX}/domains/${HOST}/analysis-requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ authorized: true, targetUrl: TARGET_URL }),
    });
    expect(admission.status).toBe(202);
    expect(admission.headers.get("cache-control")).toBe("no-store");
    await expect(admission.json()).resolves.toEqual({ hostname: HOST, jobId: JOB_ID, state: "queued" });

    const status = await fetch(`${base}/${PREFIX}/domains/${HOST}/analyses/${JOB_ID}`);
    expect(status.status).toBe(200);
    expect(status.headers.get("cache-control")).toBe("no-store");
    await expect(status.json()).resolves.toMatchObject({
      hostname: HOST, jobId: JOB_ID, state: "complete", reportId: REPORT_ID,
    });

    const reportResponse = await fetch(`${base}/${PREFIX}/reports/${REPORT_ID}`);
    expect(reportResponse.status).toBe(200);
    expect(reportResponse.headers.get("cache-control")).toBe("no-store");
    await expect(reportResponse.json()).resolves.toMatchObject({
      reportId: REPORT_ID, hostname: HOST, profileVersion: "public-audit-v1",
    });

    const history = await fetch(`${base}/${PREFIX}/domains/${HOST}/history`);
    expect(history.status).toBe(200);
    expect(history.headers.get("cache-control")).toBe("no-store");
    await expect(history.json()).resolves.toEqual([{
      reportId: REPORT_ID, hostname: HOST, profileVersion: "public-audit-v1",
      status: "complete", completedAt: timestamp, score: 100,
    }]);
    expect(reports.readPublicAuditHistory).toHaveBeenCalledWith(HOST, 12, ["requested_url_unavailable_404_v1"]);
    expect(targets.validate).toHaveBeenCalledWith(TARGET_URL, HOST);
  });

  it("serves V2 at the existing report route and never exposes its stored aggregate", async () => {
    const aggregate = publicAuditStoredAggregateV2Fixture();
    const reports = {
      readPublicAuditReport: vi.fn(async () => aggregate),
      readPublicAuditHistory: vi.fn(async () => [aggregate]),
    };
    app = await createApp({
      queue: { enqueue: vi.fn().mockResolvedValue({ outcome: "queued", jobId: JOB_ID }) },
      jobs: { readJob: vi.fn(async () => null) },
      reports,
      targets: { validate: vi.fn(() => TARGET_URL) },
    });
    const base = await app.getUrl();

    const reportResponse = await fetch(`${base}/${PREFIX}/reports/${REPORT_ID}`);
    expect(reportResponse.status).toBe(200);
    expect(reportResponse.headers.get("cache-control")).toBe("no-store");
    const report = await reportResponse.json() as Record<string, unknown>;
    expect(report).toMatchObject({
      policyVersion: "public-audit-published-report-v2",
      reportId: REPORT_ID,
      profileVersion: "public-audit-v1",
    });
    expect(report).not.toHaveProperty("run");
    expect(report).not.toHaveProperty("captureFacts");

    const historyResponse = await fetch(`${base}/${PREFIX}/domains/${HOST}/history`);
    expect(historyResponse.status).toBe(200);
    expect(historyResponse.headers.get("cache-control")).toBe("no-store");
    await expect(historyResponse.json()).resolves.toEqual([{
      reportId: REPORT_ID,
      hostname: HOST,
      profileVersion: "public-audit-v1",
      status: "complete",
      completedAt: "2026-12-11T10:01:00.000Z",
      score: 100,
    }]);
  });

  it("projects V2 history from the PostgreSQL reader adapter through HTTP without exposing sidecars", async () => {
    const aggregate = publicAuditStoredAggregateV2Fixture();
    const storedReports = {
      readById: vi.fn(async () => aggregate),
      readHistory: vi.fn(async () => [aggregate]),
    };
    const reports = new PostgresPublicAuditReportReaderAdapter(storedReports as never);
    app = await createApp({
      queue: { enqueue: vi.fn().mockResolvedValue({ outcome: "queued", jobId: JOB_ID }) },
      jobs: { readJob: vi.fn(async () => null) },
      reports,
      targets: { validate: vi.fn(() => TARGET_URL) },
    });
    const base = await app.getUrl();

    const reportResponse = await fetch(`${base}/${PREFIX}/reports/${REPORT_ID}`);

    expect(reportResponse.status).toBe(200);
    expect(reportResponse.headers.get("cache-control")).toBe("no-store");
    const report = await reportResponse.json() as Record<string, unknown>;
    expect(report).toEqual(aggregate.report);
    expect(report).not.toHaveProperty("run");
    expect(report).not.toHaveProperty("captureFacts");

    const response = await fetch(`${base}/${PREFIX}/domains/EXAMPLE.ORG./history`);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual([{
      reportId: REPORT_ID,
      hostname: HOST,
      profileVersion: "public-audit-v1",
      status: "complete",
      completedAt: "2026-12-11T10:01:00.000Z",
      score: 100,
    }]);
    expect(storedReports.readHistory).toHaveBeenCalledWith(
      HOST, 12, ["requested_url_unavailable_404_v1"],
    );
    expect(storedReports.readById).toHaveBeenCalledWith(
      REPORT_ID, ["requested_url_unavailable_404_v1"],
    );
  });

  it("returns the existing origin-window 429 contract on the dedicated API", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse(timestamp));
    const app = await createApp({
      queue: { enqueue: vi.fn().mockResolvedValue({ outcome: "queued", jobId: JOB_ID }) },
      jobs: { readJob: vi.fn(async () => ({
        hostname: HOST, jobId: JOB_ID, profileVersion: "public-audit-v1", state: "queued",
        queuedAt: timestamp, startedAt: null, checkedAt: timestamp, progress: null,
        reportId: null, errorCode: null,
      })) },
      reports: {
        readPublicAuditReport: vi.fn(async () => publicAuditReportFixture()),
        readPublicAuditHistory: vi.fn(async () => []),
      },
      targets: { validate: vi.fn(() => TARGET_URL) },
    });
    const base = await app.getUrl();
    const statusUrl = `${base}/${PREFIX}/domains/${HOST}/analyses/${JOB_ID}`;

    for (let request = 0; request < ORIGIN_RATE_LIMIT; request += 1) {
      const response = await fetch(statusUrl);
      expect(response.status, `request ${request + 1}`).toBe(200);
    }
    const limited = await fetch(statusUrl);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    expect(limited.headers.get("cache-control")).toBe("no-store");
    await expect(limited.json()).resolves.toMatchObject({ message: "rate_limited" });
  });
});

type TestProviders = {
  queue: { enqueue: (hostname: string, targetUrl: string) => Promise<{ outcome: "queued" | "running" | "capacity_reached"; jobId?: string }> };
  jobs: { readJob: (hostname: string, jobId: string) => Promise<unknown | null> };
  reports: { readPublicAuditReport: (reportId: string) => Promise<unknown | null>; readPublicAuditHistory: (hostname: string, limit: number) => Promise<unknown[]> };
  targets: { validate: (input: unknown, hostname: string) => string };
};

async function createApp(testProviders: TestProviders): Promise<INestApplication> {
  const service = new PublicAuditService(
    testProviders.queue,
    testProviders.jobs,
    testProviders.reports,
    testProviders.targets,
  );
  @Controller("public-audit")
  class PublicAuditHttpTestController extends PublicAuditController {
    constructor() { super(service); }
  }
  Reflect.defineMetadata(GUARDS_METADATA, [], PublicAuditHttpTestController);

  @Module({
    controllers: [PublicAuditHttpTestController],
  })
  class TestModule {}

  const testApp = await NestFactory.create(TestModule, { logger: ["error"] });
  testApp.useGlobalGuards(new PublicScanRateLimitGuard(new PublicScanRateLimiter()));
  testApp.setGlobalPrefix("api/desarrollo-seguro/v1");
  await testApp.listen(0, "127.0.0.1");
  return testApp;
}
