import { describe, expect, it, vi } from "vitest";
import { ServiceUnavailableException } from "@nestjs/common";
import {
  DevelopmentSecurityApiModule,
  DevelopmentSecurityHealthController,
  DevelopmentSecurityHealthService,
} from "./development-security-api.module.js";
import { PublicAuditV2ReadController } from "./public-audit-read-v2/public-audit-v2-read.controller.js";
import { PublicAuditV2AdmissionController } from "./public-audit-admission-v2/public-audit-v2-admission.controller.js";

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

describe("DevelopmentSecurityApiModule V2 read-only registration", () => {
  it("does not register V2 read providers or routes by default", () => {
    const dynamic = DevelopmentSecurityApiModule.register({});
    expect(dynamic.controllers).toBeUndefined();
    expect(dynamic.providers).toBeUndefined();
  });

  it("does not register V2 routes when the read flag is false", () => {
    const dynamic = DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "false" });
    expect(dynamic.controllers).toBeUndefined();
    expect(dynamic.providers).toBeUndefined();
  });

  it("registers the dedicated GET-only V2 reader without admission routes", () => {
    const dynamic = DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "true" });
    expect(dynamic.controllers).toEqual([PublicAuditV2ReadController]);
    // Lector, bandera de campos nuevos y servicio.
    expect(dynamic.providers).toHaveLength(3);
  });

  it("registers admission independently of the read flag and keeps the reader POST-free", () => {
    const only = DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED: "true" });
    expect(only.controllers).toEqual([PublicAuditV2AdmissionController]);
    const both = DevelopmentSecurityApiModule.register({
      DS_PUBLIC_AUDIT_V2_READ_ENABLED: "true",
      DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED: "true",
    });
    expect(both.controllers).toEqual([PublicAuditV2ReadController, PublicAuditV2AdmissionController]);
  });

  it("does not register admission when its flag is absent or false", () => {
    expect(DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "true" }).controllers)
      .toEqual([PublicAuditV2ReadController]);
    expect(DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED: "false" }).controllers)
      .toBeUndefined();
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
