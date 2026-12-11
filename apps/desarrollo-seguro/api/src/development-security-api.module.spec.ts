import { describe, expect, it, vi } from "vitest";
import { ServiceUnavailableException } from "@nestjs/common";
import {
  DevelopmentSecurityHealthController,
  DevelopmentSecurityApiModule,
  DevelopmentSecurityHealthService,
} from "./development-security-api.module.js";
import { PublicAuditController } from "./public-audit/public-audit.controller.js";
import { PUBLIC_AUDIT_CAUSAL_RULE_CATALOG, PUBLIC_AUDIT_JOB_READER, PUBLIC_AUDIT_REPORT_READER, PUBLIC_AUDIT_REQUEST_QUEUE, PUBLIC_AUDIT_TARGET_VALIDATOR } from "./public-audit/public-audit.tokens.js";
import { VersionedPublicAuditCausalRuleCatalog } from "./public-audit/public-audit-causal-rule-catalog.js";

describe("DevelopmentSecurityHealthService", () => {
  it("reports whether the isolated storage is reachable", async () => {
    const scanStore = { healthCheck: vi.fn().mockResolvedValue(true) };
    const service = new DevelopmentSecurityHealthService({ scanStore });

    await expect(service.isStorageAvailable()).resolves.toBe(true);
    expect(scanStore.healthCheck).toHaveBeenCalledOnce();
  });
});

describe("DevelopmentSecurityHealthController", () => {
  it("returns an OK status when storage is reachable", async () => {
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

describe("DevelopmentSecurityApiModule public audit composition", () => {
  it("does not register public-audit routes unless the explicit flag is true", () => {
    const disabled = DevelopmentSecurityApiModule.register({});
    const explicitlyDisabled = DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V1_ENABLED: "false" });

    expect(disabled.controllers ?? []).not.toContain(PublicAuditController);
    expect(disabled.providers).toBeUndefined();
    expect(explicitlyDisabled.controllers ?? []).not.toContain(PublicAuditController);
    expect(explicitlyDisabled.providers).toBeUndefined();
    expect(Reflect.getMetadata("controllers", DevelopmentSecurityApiModule)).not.toContain(PublicAuditController);
  });

  it("registers the dedicated controller and adapters when explicitly enabled", () => {
    const enabled = DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V1_ENABLED: "true" });

    expect(enabled.controllers).toEqual([PublicAuditController]);
    const providedTokens = enabled.providers?.map((provider) =>
      typeof provider === "function" ? provider : "provide" in provider ? provider.provide : null,
    );
    expect(providedTokens).toEqual(expect.arrayContaining([
      PUBLIC_AUDIT_REQUEST_QUEUE,
      PUBLIC_AUDIT_JOB_READER,
      PUBLIC_AUDIT_REPORT_READER,
      PUBLIC_AUDIT_TARGET_VALIDATOR,
      PUBLIC_AUDIT_CAUSAL_RULE_CATALOG,
    ]));
    expect(enabled.providers).toContainEqual({
      provide: PUBLIC_AUDIT_CAUSAL_RULE_CATALOG,
      useClass: VersionedPublicAuditCausalRuleCatalog,
    });
  });

  it.each(["TRUE", "yes", "1", "false ", ""])("rejects malformed public-audit enablement value %j", (value) => {
    expect(() => DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V1_ENABLED: value }))
      .toThrow("public_audit_configuration_invalid");
  });
});
