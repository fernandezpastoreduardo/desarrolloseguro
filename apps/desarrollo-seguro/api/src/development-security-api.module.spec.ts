import { describe, expect, it, vi } from "vitest";
import { ServiceUnavailableException } from "@nestjs/common";
import {
  DevelopmentSecurityApiModule,
  DevelopmentSecurityHealthController,
  DevelopmentSecurityHealthService,
} from "./development-security-api.module.js";
import { PublicAuditV2ReadController } from "./public-audit-read-v2/public-audit-v2-read.controller.js";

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
    expect(dynamic.providers).toHaveLength(2);
  });

  it("fails closed for invalid configuration", () => {
    expect(() => DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "enabled" }))
      .toThrow("public_audit_v2_read_flag_invalid");
  });
});
