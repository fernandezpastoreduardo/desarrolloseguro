import "reflect-metadata";
import { Module, type INestApplication } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { NestFactory } from "@nestjs/core";
import { INTERNAL_AUDIT_CRITERIA } from "@desarrolloseguro/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DevelopmentSecurityApiModule } from "../development-security-api.module.js";
import { PublicScanRateLimitGuard } from "../public-scan/public-scan-rate-limit.js";
import { PublicAuditV2PrivateReviewController } from "./public-audit-v2-private-review.controller.js";
import { resolvePublicAuditV2PrivateReviewEnabled } from "./public-audit-v2-read-config.js";
import { PublicAuditV2PrivateReviewService } from "./public-audit-v2-private-review.service.js";

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-private-review.md. Solo datos sintéticos.
const FLAG = "DS_PUBLIC_AUDIT_V2_PRIVATE_REVIEW_ENABLED";
const LATEST = "123e4567-e89b-42d3-a456-426614174200";
const OLDER = "123e4567-e89b-42d3-a456-426614174201";

function summary(status = "pass") {
  return {
    policyVersion: "internal-audit-public-v1",
    status: "complete",
    observedAt: new Date(Date.now() - 60_000).toISOString(),
    criteria: Object.keys(INTERNAL_AUDIT_CRITERIA).map((id) => ({ id, status })),
  };
}

function reports(latest: string | null = LATEST) {
  return {
    readReportAggregate: vi.fn(async () => null),
    readHistory: vi.fn(async () => latest === null ? [] : [{ report: { reportId: latest, hostname: "grumphya.com" } }]),
  };
}

function service(latestSummary: unknown, latest: string | null = LATEST) {
  const reader = reports(latest);
  const summaries = { readLatestSummary: vi.fn(async () => latestSummary) };
  return { reader, summaries, service: new PublicAuditV2PrivateReviewService(reader, summaries) };
}

describe("revisión interna en la API V2", () => {
  it("la bandera está apagada si no se define y solo admite true o false", () => {
    expect(resolvePublicAuditV2PrivateReviewEnabled({})).toBe(false);
    expect(resolvePublicAuditV2PrivateReviewEnabled({ [FLAG]: "false" })).toBe(false);
    expect(resolvePublicAuditV2PrivateReviewEnabled({ [FLAG]: "true" })).toBe(true);
    expect(() => resolvePublicAuditV2PrivateReviewEnabled({ [FLAG]: "1" })).toThrow("public_audit_v2_private_review_flag_invalid");
  });

  it.each([
    ["sin definir", {}],
    ["apagada", { [FLAG]: "false" }],
    ["encendida sin lectura V2", { [FLAG]: "true", DS_PUBLIC_AUDIT_V2_READ_ENABLED: "false" }],
  ])("no registra la ruta con la bandera %s", (_name, environment) => {
    const module = DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "true", ...environment });
    expect((module.controllers ?? []).map((controller) => controller.name)).not.toContain("PublicAuditV2PrivateReviewController");
  });

  it("registra la ruta solo con lectura V2 y bandera encendidas", () => {
    const module = DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "true", [FLAG]: "true" });
    expect((module.controllers ?? []).map((controller) => controller.name)).toContain("PublicAuditV2PrivateReviewController");
  });

  it("sirve día y resultado solo para el último informe de grumphya.com", async () => {
    const current = service(summary("fail"));
    await expect(current.service.getPrivateReview(LATEST)).resolves.toStrictEqual({
      policyVersion: "private-review-public-v2",
      reviewedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/u),
      outcome: "con_aspectos_a_mejorar",
    });
    expect(current.reader.readHistory).toHaveBeenCalledWith("grumphya.com", 1);
  });

  it.each([
    ["informe anterior u otro dominio", summary(), LATEST, OLDER],
    ["sin informes V2", summary(), null, LATEST],
    ["sin proyección", null, LATEST, LATEST],
  ])("responde 404 con %s", async (_name, latestSummary, latest, requested) => {
    const current = service(latestSummary, latest);
    await expect(current.service.getPrivateReview(requested)).rejects.toMatchObject({ status: 404 });
    if (requested !== latest) expect(current.summaries.readLatestSummary).not.toHaveBeenCalled();
  });

  it("rechaza un identificador inválido sin leer nada", async () => {
    const current = service(summary());
    await expect(current.service.getPrivateReview("x")).rejects.toMatchObject({ status: 400 });
    expect(current.reader.readHistory).not.toHaveBeenCalled();
  });

  it("responde 503 ante un dato mal formado y lo anota sin contenido", async () => {
    const current = service({ policyVersion: "secreto-sintetico" });
    const log = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    await expect(current.service.getPrivateReview(LATEST)).rejects.toMatchObject({ status: 503 });
    const written = log.mock.calls.map(([chunk]) => String(chunk)).join("");
    log.mockRestore();
    expect(written).toBe("development_security_private_review_failed category=private_review_summary_invalid\n");
  });
});

describe("revisión interna por HTTP (controlador real)", () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    if (app) await app.close();
    app = undefined;
  });

  it("sirve el resumen sin caché y limita la frecuencia como las demás lecturas", async () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, PublicAuditV2PrivateReviewController)).toStrictEqual([PublicScanRateLimitGuard]);
    Reflect.defineMetadata(GUARDS_METADATA, [], PublicAuditV2PrivateReviewController);
    Reflect.defineMetadata("design:paramtypes", [PublicAuditV2PrivateReviewService], PublicAuditV2PrivateReviewController);
    const body = { policyVersion: "private-review-public-v2", reviewedOn: "2026-12-24", outcome: "sin_incidencias" };
    const getPrivateReview = vi.fn().mockResolvedValue(body);
    class TestModule {}
    Module({
      controllers: [PublicAuditV2PrivateReviewController],
      providers: [{ provide: PublicAuditV2PrivateReviewService, useValue: { getPrivateReview } }],
    })(TestModule);
    app = await NestFactory.create(TestModule, { logger: false });
    await app.listen(0, "127.0.0.1");

    const response = await fetch(`${await app.getUrl()}/public-audit-v2/reports/${LATEST}/private-review`);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toStrictEqual(body);
    expect(getPrivateReview).toHaveBeenCalledWith(LATEST);
  });
});
