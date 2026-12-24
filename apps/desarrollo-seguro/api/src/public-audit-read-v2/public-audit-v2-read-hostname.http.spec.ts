import "reflect-metadata";
import { Module, type INestApplication } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { NestFactory } from "@nestjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2ReadController } from "./public-audit-v2-read.controller.js";
import { PublicAuditV2ReadService } from "./public-audit-v2-read.service.js";
import { PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS, PUBLIC_AUDIT_V2_REPORT_READER } from "./public-audit-v2-read.tokens.js";

const API_PREFIX = "api/desarrollo-seguro/v1";

/**
 * Prueba HTTP real del controlador con el servicio real (solo el lector de almacenamiento es doble).
 * Comprueba cómo llega el hostname tras la decodificación de ruta del framework.
 */
const reader = {
  readReportAggregate: vi.fn(async () => null),
  readHistory: vi.fn(async () => []),
};

@Module({
  controllers: [PublicAuditV2ReadController],
  providers: [
    PublicAuditV2ReadService,
    { provide: PUBLIC_AUDIT_V2_REPORT_READER, useValue: reader },
    { provide: PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS, useValue: false },
  ],
})
class PublicAuditV2ReadHostnameHttpTestModule {}

Reflect.defineMetadata(GUARDS_METADATA, [], PublicAuditV2ReadController);
Reflect.defineMetadata("design:paramtypes", [PublicAuditV2ReadService], PublicAuditV2ReadController);

describe("public audit V2 read hostname over HTTP (real controller and service)", () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    if (app) await app.close();
    app = undefined;
    vi.clearAllMocks();
  });

  async function startApp(): Promise<string> {
    app = await createTestApplication();
    return app.getUrl();
  }

  it("answers hostname_percent_encoding for a percent sign that arrives as %25 (client encodeURIComponent)", async () => {
    const baseUrl = await startApp();

    const response = await fetch(`${baseUrl}/${API_PREFIX}/public-audit-v2/domains/${encodeURIComponent("ex%41mple.com")}/history`);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ message: "hostname_percent_encoding", statusCode: 400 });
    expect(reader.readHistory).not.toHaveBeenCalled();
  });

  it("answers hostname_reserved_suffix for a reserved suffix in the path without reading storage (H6)", async () => {
    const baseUrl = await startApp();

    const response = await fetch(`${baseUrl}/${API_PREFIX}/public-audit-v2/domains/${encodeURIComponent("x.test")}/history`);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ message: "hostname_reserved_suffix", statusCode: 400 });
    expect(reader.readHistory).not.toHaveBeenCalled();
  });

  it("decides by standard route decoding: a raw %41 in the path is read as example.com (decision 2026-12-24, no raw URL)", async () => {
    const baseUrl = await startApp();

    const response = await fetch(`${baseUrl}/${API_PREFIX}/public-audit-v2/domains/ex%41mple.com/history`);

    expect(response.status).toBe(200);
    expect(reader.readHistory).toHaveBeenCalledWith("example.com", 12);
  });

  it("keeps invalid_public_audit_v2_hostname for other invalid hostnames over HTTP", async () => {
    const baseUrl = await startApp();

    const response = await fetch(`${baseUrl}/${API_PREFIX}/public-audit-v2/domains/127.0.0.1/history`);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ message: "invalid_public_audit_v2_hostname", statusCode: 400 });
    expect(reader.readHistory).not.toHaveBeenCalled();
  });

  it("reads history for a stored valid hostname over HTTP (criterion 5)", async () => {
    const baseUrl = await startApp();

    const response = await fetch(`${baseUrl}/${API_PREFIX}/public-audit-v2/domains/${encodeURIComponent("bücher.de")}/history`);

    expect(response.status).toBe(200);
    expect(reader.readHistory).toHaveBeenCalledWith("xn--bcher-kva.de", 12);
  });
});

async function createTestApplication(): Promise<INestApplication> {
  const testApp = await NestFactory.create(PublicAuditV2ReadHostnameHttpTestModule, { logger: ["error"] });
  testApp.setGlobalPrefix(API_PREFIX);
  await testApp.listen(0, "127.0.0.1");
  return testApp;
}
