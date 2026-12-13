import { describe, expect, it } from "vitest";
import { DevelopmentSecurityApiModule } from "./development-security-api.module.js";
import { PublicAuditV2ReadController } from "./public-audit-read-v2/public-audit-v2-read.controller.js";
import { PublicScanController } from "./public-scan/public-scan.controller.js";

describe("DevelopmentSecurityApiModule V2 read-only registration", () => {
  it("does not register V2 read providers or routes by default", () => {
    const dynamic = DevelopmentSecurityApiModule.register({});
    expect(dynamic.controllers).toBeUndefined();
    expect(dynamic.providers).toBeUndefined();
  });

  it("registers the dedicated GET-only V2 reader without admission routes", () => {
    const dynamic = DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "true" });
    expect(dynamic.controllers).toEqual([PublicAuditV2ReadController]);
    expect(dynamic.controllers).not.toContain(PublicScanController);
    expect(dynamic.providers).toHaveLength(2);
  });

  it("fails closed for invalid configuration", () => {
    expect(() => DevelopmentSecurityApiModule.register({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "enabled" }))
      .toThrow("public_audit_v2_read_flag_invalid");
  });
});
