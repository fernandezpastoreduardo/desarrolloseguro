import { describe, expect, it, vi } from "vitest";
import { type DynamicModule, ServiceUnavailableException } from "@nestjs/common";
import {
  DevelopmentSecurityApiModule,
  DevelopmentSecurityHealthController,
  DevelopmentSecurityHealthService,
} from "./development-security-api.module.js";
import { PublicAuditV2ReadController } from "./public-audit-read-v2/public-audit-v2-read.controller.js";
import { PublicAuditV2AdmissionController } from "./public-audit-admission-v2/public-audit-v2-admission.controller.js";
import { PublicReviewRequestAvailabilityController } from "./public-review-request/public-review-request-availability.controller.js";
import { PublicReviewRequestController } from "./public-review-request/public-review-request.controller.js";
import { PublicReviewRequestRateLimitGuard } from "./public-review-request/public-review-request-rate-limit.guard.js";
import { PublicReviewRequestRateLimiter } from "./public-review-request/public-review-request-rate-limiter.js";
import { PublicReviewRequestService } from "./public-review-request/public-review-request.service.js";
import { PostgresReviewRequestStore } from "./public-review-request/public-review-request.postgres.js";
import { ReviewMailDispatcher } from "./review-mail/review-mail-dispatcher.js";
import { ReviewMailScheduler } from "./review-mail/review-mail-scheduler.js";

describe("DevelopmentSecurityHealthService", () => {
  it("reports whether isolated storage is reachable", async () => {
    const scanStore = { healthCheck: vi.fn().mockResolvedValue(true) };
    const service = new DevelopmentSecurityHealthService({ scanStore });

    await expect(service.isStorageAvailable()).resolves.toBe(true);
    expect(scanStore.healthCheck).toHaveBeenCalledOnce();
  });
});

describe("DevelopmentSecurityHealthController", () => {
  it("returns OK when storage is reachable", async () => {
    const health = new DevelopmentSecurityHealthService({
      scanStore: { healthCheck: vi.fn().mockResolvedValue(true) },
    });
    const controller = new DevelopmentSecurityHealthController(health);

    await expect(controller.getHealth()).resolves.toEqual({ status: "ok" });
  });

  it("returns service unavailable when storage is unreachable", async () => {
    const health = new DevelopmentSecurityHealthService({
      scanStore: { healthCheck: vi.fn().mockResolvedValue(false) },
    });
    const controller = new DevelopmentSecurityHealthController(health);

    try {
      await controller.getHealth();
      throw new Error("expected_storage_unavailable");
    } catch (error) {
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      if (error instanceof ServiceUnavailableException) {
        expect(error.getStatus()).toBe(503);
        expect(error.message).toBe("development_security_unavailable");
      }
    }
  });
});

// Las rutas y proveedores de solicitud de revisión están siempre registrados (apagada: disponibilidad y
// envío rechazado, sin almacén ni cola). Estas pruebas miran solo las piezas V2.
const REVIEW_CONTROLLERS: unknown[] = [PublicReviewRequestController, PublicReviewRequestAvailabilityController];
const REVIEW_PROVIDER_TOKENS: unknown[] = [
  "PUBLIC_REVIEW_REQUEST_ENABLED",
  PublicReviewRequestRateLimiter,
  PublicReviewRequestRateLimitGuard,
  PublicReviewRequestService,
  PostgresReviewRequestStore,
  ReviewMailDispatcher,
  ReviewMailScheduler,
];

function v2Controllers(dynamic: DynamicModule): unknown[] {
  return (dynamic.controllers ?? []).filter((controller) => !REVIEW_CONTROLLERS.includes(controller));
}

function v2Providers(dynamic: DynamicModule): unknown[] {
  return (dynamic.providers ?? []).filter((provider) => {
    const token = typeof provider === "object" && provider !== null && "provide" in provider ? provider.provide : provider;
    return !REVIEW_PROVIDER_TOKENS.includes(token);
  });
}

describe("DevelopmentSecurityApiModule V2 read-only registration", () => {
  it("does not register V2 read providers or routes by default", () => {
    const dynamic = DevelopmentSecurityApiModule.register({});
    expect(v2Controllers(dynamic)).toEqual([]);
    expect(v2Providers(dynamic)).toEqual([]);
  });

  it("does not register V2 routes when the read flag is false", () => {
    const dynamic = DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "false" });
    expect(v2Controllers(dynamic)).toEqual([]);
    expect(v2Providers(dynamic)).toEqual([]);
  });

  it("registers the dedicated GET-only V2 reader without admission routes", () => {
    const dynamic = DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "true" });
    expect(v2Controllers(dynamic)).toEqual([PublicAuditV2ReadController]);
    expect(v2Providers(dynamic)).toHaveLength(2);
  });

  it("registers admission independently of the read flag and keeps the reader POST-free", () => {
    const only = DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED: "true" });
    expect(v2Controllers(only)).toEqual([PublicAuditV2AdmissionController]);
    const both = DevelopmentSecurityApiModule.register({
      DS_PUBLIC_AUDIT_V2_READ_ENABLED: "true",
      DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED: "true",
    });
    expect(v2Controllers(both)).toEqual([PublicAuditV2ReadController, PublicAuditV2AdmissionController]);
  });

  it("does not register admission when its flag is absent or false", () => {
    expect(v2Controllers(DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "true" })))
      .toEqual([PublicAuditV2ReadController]);
    expect(v2Controllers(DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED: "false" })))
      .toEqual([]);
  });

  it("fails closed for an invalid admission flag", () => {
    expect(() => DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED: "on" }))
      .toThrow("public_audit_v2_admission_flag_invalid");
  });

  it("fails closed for invalid configuration", () => {
    expect(() => DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "enabled" }))
      .toThrow("public_audit_v2_read_flag_invalid");
  });
});
