import "reflect-metadata";
import { Module, type INestApplication } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { NestFactory } from "@nestjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2ReadController } from "./public-audit-v2-read.controller.js";
import { PublicAuditV2ReadService } from "./public-audit-v2-read.service.js";

const API_PREFIX = "api/desarrollo-seguro/v1";
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const service = {
  getHistory: vi.fn().mockResolvedValue([]),
  getReport: vi.fn().mockResolvedValue({ reportId: REPORT_ID, hostname: "example.org" }),
};

@Module({
  controllers: [PublicAuditV2ReadController],
  providers: [{ provide: PublicAuditV2ReadService, useValue: service }],
})
class PublicAuditV2ReadHttpTestModule {}

Reflect.defineMetadata(GUARDS_METADATA, [], PublicAuditV2ReadController);
Reflect.defineMetadata("design:paramtypes", [PublicAuditV2ReadService], PublicAuditV2ReadController);

describe("public audit V2 read API over HTTP", () => {
  let app: INestApplication;

  afterEach(async () => {
    if (app) await app.close();
    vi.clearAllMocks();
  });

  it("serves history and report as no-store GET endpoints", async () => {
    app = await createTestApplication();
    const baseUrl = await app.getUrl();

    const history = await fetch(`${baseUrl}/${API_PREFIX}/public-audit-v2/domains/example.org/history`);
    expect(history.status, await history.clone().text()).toBe(200);
    expect(history.headers.get("cache-control")).toBe("no-store");
    await expect(history.json()).resolves.toEqual([]);
    expect(service.getHistory).toHaveBeenCalledWith("example.org");

    const report = await fetch(`${baseUrl}/${API_PREFIX}/public-audit-v2/reports/${REPORT_ID}`);
    expect(report.status, await report.clone().text()).toBe(200);
    expect(report.headers.get("cache-control")).toBe("no-store");
    await expect(report.json()).resolves.toEqual({ reportId: REPORT_ID, hostname: "example.org" });
    expect(service.getReport).toHaveBeenCalledWith(REPORT_ID);
  });

  it("does not expose an admission route", async () => {
    app = await createTestApplication();
    const response = await fetch(
      `${await app.getUrl()}/${API_PREFIX}/public-audit-v2/domains/example.org/analysis-requests`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
    );

    expect(response.status).toBe(404);
    expect(service.getHistory).not.toHaveBeenCalled();
    expect(service.getReport).not.toHaveBeenCalled();
  });
});

async function createTestApplication(): Promise<INestApplication> {
  const testApp = await NestFactory.create(PublicAuditV2ReadHttpTestModule, { logger: ["error"] });
  testApp.setGlobalPrefix(API_PREFIX);
  await testApp.listen(0, "127.0.0.1");
  return testApp;
}
