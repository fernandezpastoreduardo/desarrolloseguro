import { describe, expect, it } from "vitest";
import { resolvePublicAuditV2BrowserEnabled } from "./public-audit-v2-browser-config.js";

describe("resolvePublicAuditV2BrowserEnabled", () => {
  it("is disabled by default and when false", () => {
    expect(resolvePublicAuditV2BrowserEnabled({})).toBe(false);
    expect(resolvePublicAuditV2BrowserEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "false" })).toBe(false);
  });

  it("is enabled only by the exact value true", () => {
    expect(resolvePublicAuditV2BrowserEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true" })).toBe(true);
  });

  it.each(["TRUE", "1", "", "yes", " true"])("rejects %j before opening resources", (value) => {
    expect(() => resolvePublicAuditV2BrowserEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: value }))
      .toThrow("public_audit_v2_browser_flag_invalid");
  });
});
